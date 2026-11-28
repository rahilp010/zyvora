import { randomUUID } from 'node:crypto';
import type {
  DiamondDimensions,
  DiamondRecord,
  FacetParameter,
  ProcessRecipe,
  ProgramWaypoint,
} from '../shared/contracts';

const round2 = (n: number) => Math.round(n * 100) / 100;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

export function defaultDimensionsForShape(shape: string, carat: number | null): DiamondDimensions {
  const ct = carat && carat > 0 ? carat : 1.0;
  const scale = Math.cbrt(ct);
  const normalized = shape.toLowerCase();

  if (normalized.includes('oval')) {
    const lengthMm = round2(8.1 * scale);
    const widthMm = round2(5.7 * scale);
    return {
      diameterMm: widthMm,
      lengthMm,
      widthMm,
      totalDepthMm: round2(3.55 * scale),
      tablePercent: 58,
      crownAngleDeg: 34.5,
      crownHeightPercent: 14.5,
      pavilionAngleDeg: 40.8,
      pavilionDepthPercent: 43.0,
      girdleThicknessPercent: 3.5,
      culetPercent: 0.5,
    };
  }
  if (normalized.includes('princess')) {
    const sideMm = round2(5.5 * scale);
    return {
      diameterMm: sideMm,
      lengthMm: sideMm,
      widthMm: sideMm,
      totalDepthMm: round2(3.85 * scale),
      tablePercent: 68,
      crownAngleDeg: 36.0,
      crownHeightPercent: 12.0,
      pavilionAngleDeg: 42.0,
      pavilionDepthPercent: 54.0,
      girdleThicknessPercent: 3.8,
      culetPercent: 0.5,
    };
  }
  if (normalized.includes('emerald')) {
    const lengthMm = round2(6.9 * scale);
    const widthMm = round2(5.0 * scale);
    return {
      diameterMm: widthMm,
      lengthMm,
      widthMm,
      totalDepthMm: round2(3.25 * scale),
      tablePercent: 64,
      crownAngleDeg: 32.5,
      crownHeightPercent: 13.0,
      pavilionAngleDeg: 41.2,
      pavilionDepthPercent: 48.0,
      girdleThicknessPercent: 3.6,
      culetPercent: 0.8,
    };
  }

  const dia = round2(6.5 * scale);
  return {
    diameterMm: dia,
    lengthMm: dia,
    widthMm: dia,
    totalDepthMm: round2(dia * 0.618),
    tablePercent: 57,
    crownAngleDeg: 34.5,
    crownHeightPercent: 15.0,
    pavilionAngleDeg: 40.8,
    pavilionDepthPercent: 43.0,
    girdleThicknessPercent: 3.5,
    culetPercent: 0.4,
  };
}

export function defaultFacetsForDimensions(shape: string, dims: DiamondDimensions): FacetParameter[] {
  const facets: FacetParameter[] = [
    {
      id: randomUUID(),
      name: 'Table',
      tier: 'Table',
      azimuthDeg: 0,
      elevationDeg: 0,
      rotaryIndexDeg: 0,
      targetDepthMm: round3(dims.totalDepthMm * 0.05),
      feedRateMmMin: 25,
      spindleRpm: 3200,
      polishingPressureN: 8.5,
      polishingDwellSec: 25,
    },
  ];

  const mainCount = shape.toLowerCase().includes('princess') || shape.toLowerCase().includes('emerald') ? 4 : 8;
  const stepAngle = 360 / mainCount;

  for (let i = 0; i < mainCount; i += 1) {
    const az = round2(i * stepAngle);
    facets.push({
      id: randomUUID(),
      name: `Crown Main ${i + 1}`,
      tier: 'Crown',
      azimuthDeg: az,
      elevationDeg: dims.crownAngleDeg,
      rotaryIndexDeg: az,
      targetDepthMm: round3((dims.totalDepthMm * dims.crownHeightPercent) / 100),
      feedRateMmMin: 30,
      spindleRpm: 3600,
      polishingPressureN: 7.0,
      polishingDwellSec: 18,
    });
  }

  for (let i = 0; i < mainCount; i += 1) {
    const az = round2(i * stepAngle + stepAngle / 2);
    facets.push({
      id: randomUUID(),
      name: `Pavilion Main ${i + 1}`,
      tier: 'Pavilion',
      azimuthDeg: az,
      elevationDeg: dims.pavilionAngleDeg,
      rotaryIndexDeg: az,
      targetDepthMm: round3((dims.totalDepthMm * dims.pavilionDepthPercent) / 100),
      feedRateMmMin: 28,
      spindleRpm: 3400,
      polishingPressureN: 6.5,
      polishingDwellSec: 20,
    });
  }

  facets.push({
    id: randomUUID(),
    name: 'Girdle Rim',
    tier: 'Girdle',
    azimuthDeg: 0,
    elevationDeg: 90,
    rotaryIndexDeg: 0,
    targetDepthMm: round3((dims.totalDepthMm * dims.girdleThicknessPercent) / 100),
    feedRateMmMin: 40,
    spindleRpm: 2800,
    polishingPressureN: 4.5,
    polishingDwellSec: 15,
  });

  return facets;
}

export function generateProgramWaypoints(
  diamond: DiamondRecord | null,
  recipe: ProcessRecipe | null,
  operationType: 'Cutting' | 'Polishing',
): ProgramWaypoint[] {
  const dims = diamond?.dimensions ?? defaultDimensionsForShape('Round brilliant', 1.0);
  const facets = diamond?.facets?.length ? diamond.facets : defaultFacetsForDimensions('Round brilliant', dims);
  const radius = Math.max(1.5, Math.min(18, dims.diameterMm / 2 + 2.5));
  const baseRpm = recipe?.spindleRpm ?? (operationType === 'Cutting' ? 12000 : 3400);
  const baseFeed = recipe?.feedRateMmMin ?? (operationType === 'Cutting' ? 120 : 45);
  const basePressure = operationType === 'Polishing' ? recipe?.targetPressureN ?? 7.5 : 0;

  const waypoints: ProgramWaypoint[] = [
    {
      step: 1,
      command: 'G00',
      label: 'Safe clearance approach',
      x: 0,
      y: 0,
      z: 18,
      a: 0,
      feedRateMmMin: 600,
      spindleRpm: baseRpm,
      pressureN: 0,
    },
  ];

  const subset = facets.slice(0, 10);
  subset.forEach((facet, index) => {
    const rad = (facet.azimuthDeg * Math.PI) / 180;
    const radialScale = facet.tier === 'Table' ? 0.25 : facet.tier === 'Girdle' ? 1.0 : 0.72;
    const x = round3(Math.cos(rad) * radius * radialScale);
    const y = round3(Math.sin(rad) * radius * radialScale);
    const z = round3(
      facet.tier === 'Table'
        ? 4.0
        : facet.tier === 'Crown'
          ? 2.2
          : facet.tier === 'Girdle'
            ? 0.0
            : -2.4,
    );

    waypoints.push({
      step: index + 2,
      command: operationType === 'Cutting' ? 'FACET' : 'POLISH',
      label: `${operationType === 'Cutting' ? 'Cut' : 'Polish'} ${facet.name}`,
      x,
      y,
      z,
      a: round2(facet.rotaryIndexDeg),
      feedRateMmMin: facet.feedRateMmMin || baseFeed,
      spindleRpm: operationType === 'Cutting' ? baseRpm : facet.spindleRpm || baseRpm,
      pressureN: operationType === 'Polishing' ? facet.polishingPressureN || basePressure : 0,
    });
  });

  waypoints.push({
    step: waypoints.length + 1,
    command: 'G00',
    label: 'Retract to safe park height',
    x: 0,
    y: 0,
    z: 20,
    a: 0,
    feedRateMmMin: 600,
    spindleRpm: 0,
    pressureN: 0,
  });

  return waypoints;
}
