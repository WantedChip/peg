import fs from 'node:fs';
import path from 'node:path';
import {
  generateZoneBoundaries,
  mergeDynamicAreaAnchors,
  validateZoneTopology,
  type ZoneAnchorDataset,
} from '../src/app/map/zoneBoundaries';

export interface GenerateZonesCliOptions {
  anchorsPath?: string;
  outputPath?: string;
  extraVenuesPaths?: string[];
}

/**
 * Generates `src/app/map/zones.geojson` from verified `zoneAnchors.json` (and optional
 * discovered venue JSON files so boundaries adapt automatically to areas under each zone).
 */
export function runGenerateZones(options: GenerateZonesCliOptions = {}) {
  const anchorsPath =
    options.anchorsPath ?? path.resolve(process.cwd(), 'src/app/map/zoneAnchors.json');
  const outputPath =
    options.outputPath ?? path.resolve(process.cwd(), 'src/app/map/zones.geojson');

  let dataset = JSON.parse(fs.readFileSync(anchorsPath, 'utf8')) as ZoneAnchorDataset;

  if (options.extraVenuesPaths && options.extraVenuesPaths.length > 0) {
    const extraByZone: Record<string, Array<[number, number]>> = {};
    for (const filePath of options.extraVenuesPaths) {
      if (!fs.existsSync(filePath)) continue;
      const venues = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Array<{
        zone_id?: string;
        lat?: number;
        lng?: number;
      }>;
      for (const v of venues) {
        if (!v.zone_id || typeof v.lat !== 'number' || typeof v.lng !== 'number') continue;
        if (!extraByZone[v.zone_id]) extraByZone[v.zone_id] = [];
        extraByZone[v.zone_id].push([v.lng, v.lat]);
      }
    }
    dataset = mergeDynamicAreaAnchors(dataset, extraByZone);
  }

  const collection = generateZoneBoundaries(dataset, {
    minVertices: 36,
    maxVertices: 92,
    maxSegmentLengthDeg: 0.0045,
  });

  const report = validateZoneTopology(collection);
  if (!report.valid) {
    throw new Error(`Zone topology validation failed:\n${report.errors.join('\n')}`);
  }

  fs.writeFileSync(outputPath, JSON.stringify(collection, null, 2) + '\n', 'utf8');
  return { collection, report, outputPath };
}

const isDirect =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv.some((arg: string) => arg.endsWith('generate-zones.ts'));

if (isDirect) {
  const { collection, report, outputPath } = runGenerateZones();
  console.log(`Generated ${collection.features.length} non-rectangular zones -> ${outputPath}`);
  for (const [id, count] of Object.entries(report.zoneVertexCounts)) {
    console.log(
      `  ${id.padEnd(13)} vertices=${String(count).padStart(2)} axisAligned=${report.axisAlignedCounts[id]}`
    );
  }
  console.log(`Touching shared seams: ${report.touchingSeams.length}, Crossings: ${report.crossingPairs.length}`);
}
