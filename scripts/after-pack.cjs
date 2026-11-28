const fs = require('node:fs/promises');
const path = require('node:path');

const BUNDLED_APP_PACKAGES = new Set([
  '@babel/runtime',
  'fast-png',
  'fflate',
  'jspdf',
  'lucide-react',
  'react',
  'react-dom',
  'scheduler',
  'tailwindcss',
  'three',
  'zod',
]);

const LICENSE_FILE_PATTERN = /^(LICENSE|LICENCE|NOTICE|COPYING|UNLICENSE)([._-].*)?$/i;

function packageNameFromLockPath(lockPath) {
  const segments = lockPath.split('/');
  const nodeModulesIndex = segments.lastIndexOf('node_modules');

  if (nodeModulesIndex < 0 || !segments[nodeModulesIndex + 1]) {
    return null;
  }

  const firstSegment = segments[nodeModulesIndex + 1];
  return firstSegment.startsWith('@')
    ? `${firstSegment}/${segments[nodeModulesIndex + 2]}`
    : firstSegment;
}

async function licenseFilesIn(packageDirectory) {
  const entries = await fs.readdir(packageDirectory, { withFileTypes: true });

  return entries
    .filter((entry) => entry.isFile() && LICENSE_FILE_PATTERN.test(entry.name))
    .map((entry) => entry.name)
    .sort();
}

module.exports = async function afterPack(context) {
  if (!context.appOutDir) {
    throw new Error('electron-builder did not provide appOutDir to the afterPack hook.');
  }

  const projectDirectory = process.cwd();
  const lock = JSON.parse(
    await fs.readFile(path.join(projectDirectory, 'package-lock.json'), 'utf8'),
  );
  const packages = Object.entries(lock.packages ?? {})
    .filter(([lockPath, metadata]) => {
      const name = packageNameFromLockPath(lockPath);
      return name && (metadata.dev !== true || BUNDLED_APP_PACKAGES.has(name));
    })
    .sort(([left], [right]) => left.localeCompare(right));

  const sections = [];

  for (const [lockPath, metadata] of packages) {
    const packageDirectory = path.join(projectDirectory, ...lockPath.split('/'));
    let packageJson;

    try {
      packageJson = JSON.parse(
        await fs.readFile(path.join(packageDirectory, 'package.json'), 'utf8'),
      );
    } catch (error) {
      if (error.code === 'ENOENT' && (metadata.optional || metadata.devOptional)) {
        continue;
      }

      throw new Error(`Could not read package metadata for ${lockPath}.`, { cause: error });
    }

    const licenseFiles = await licenseFilesIn(packageDirectory);
    if (licenseFiles.length === 0) {
      throw new Error(`No license text found for ${packageJson.name}@${packageJson.version}.`);
    }

    for (const licenseFile of licenseFiles) {
      const text = await fs.readFile(path.join(packageDirectory, licenseFile), 'utf8');
      sections.push(
        `${packageJson.name}@${packageJson.version}\n` +
          `Declared license: ${packageJson.license ?? metadata.license ?? 'not specified'}\n` +
          `Source file: ${licenseFile}\n\n${text.trim()}`,
      );
    }
  }

  if (sections.length === 0) {
    throw new Error('No third-party license texts were found for the packaged application.');
  }

  const noticesPath = path.join(
    context.appOutDir,
    'resources',
    'THIRD-PARTY-NOTICES.txt',
  );
  await fs.mkdir(path.dirname(noticesPath), { recursive: true });
  await fs.writeFile(
    noticesPath,
    `ZYVORA third-party software notices\n\n${sections.join('\n\n---\n\n')}\n`,
    'utf8',
  );
};
