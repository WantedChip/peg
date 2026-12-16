import { createServer } from 'vite';

/**
 * Executes `scripts/generate-zones.ts` through Vite's SSR module loader (`ssrLoadModule`)
 * so zone generation runs reliably under standard Node without `vite-node`.
 */
async function main() {
  const server = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
    logLevel: 'silent',
  });

  try {
    const mod = await server.ssrLoadModule('/scripts/generate-zones.ts');
    const { collection, report, outputPath } = mod.runGenerateZones();
    console.log(
      `Generated ${collection.features.length} non-rectangular zones -> ${outputPath}`
    );
    for (const [id, count] of Object.entries(report.zoneVertexCounts)) {
      console.log(
        `  ${id.padEnd(13)} vertices=${String(count).padStart(2)} axisAligned=${report.axisAlignedCounts[id]}`
      );
    }
    console.log(
      `Touching shared seams: ${report.touchingSeams.length}, Crossings: ${report.crossingPairs.length}`
    );
  } finally {
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
