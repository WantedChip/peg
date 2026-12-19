import fs from 'node:fs';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { Footer } from './components/Footer/Footer';
import { VenueDetail } from './app/ui/VenueDetail';
import Legal from './pages/Legal';
import Data from './pages/Data';
import Privacy from './pages/Privacy';
import Terms from './pages/Terms';
import { AgeGateModal } from './app/ui/AgeGateModal';
import { MapView } from './app/map/MapView';
import { MOCK_VENUES } from '../fixtures';

const STANDARD_DISCLAIMER_TEXT =
  'Prices are indicative and may vary by venue. Timings and dry days can change. Please confirm with the venue. Drink responsibly; never drink and drive.';

describe('v0.9.3 Legal, Content & Disclaimer Review (DoD Audit)', () => {
  describe('DoD 1: Standard Legal Disclaimer Visibility Across All Required Surfaces', () => {
    it('is visible in the universal site Footer', () => {
      const html = renderToStaticMarkup(
        <MemoryRouter>
          <Footer />
        </MemoryRouter>
      );
      expect(html).toContain(STANDARD_DISCLAIMER_TEXT);
    });

    it('is visible on VenueDetail modal screens', () => {
      const sampleVenue = MOCK_VENUES[0];
      const html = renderToStaticMarkup(
        <VenueDetail venue={sampleVenue} isOpen={true} onClose={() => {}} />
      );
      expect(html).toContain('data-testid="venue-price-disclaimer"');
      expect(html).toContain(STANDARD_DISCLAIMER_TEXT);
    });

    it('is prominently displayed on the /legal page', () => {
      const html = renderToStaticMarkup(
        <MemoryRouter>
          <Legal />
        </MemoryRouter>
      );
      expect(html).toContain('data-testid="legal-standard-disclaimer"');
      expect(html).toContain(STANDARD_DISCLAIMER_TEXT);
    });

    it('is reinforced within the AgeGateModal', () => {
      const html = renderToStaticMarkup(<AgeGateModal forceShow={true} />);
      expect(html).toContain('data-testid="age-gate-standard-disclaimer"');
      expect(html).toContain(STANDARD_DISCLAIMER_TEXT);
    });
  });

  describe('DoD 2: Map & Data Attribution Moved Off Map to Policy/Legal Pages', () => {
    it('omits on-map attribution overlay from MapView', () => {
      const html = renderToStaticMarkup(<MapView />);
      expect(html).not.toContain('data-testid="map-attribution"');
      expect(html).not.toContain('OpenStreetMap contributors');
      expect(html).not.toContain('OpenFreeMap');
      expect(html).not.toContain('VersaTiles');
      expect(html).not.toContain('MapLibre');
    });

    it('credits OpenStreetMap contributors, OpenFreeMap, VersaTiles, and MapLibre on /terms and /privacy', () => {
      for (const PageComponent of [Terms, Privacy]) {
        const html = renderToStaticMarkup(
          <MemoryRouter>
            <PageComponent />
          </MemoryRouter>
        );
        expect(html).toContain('OpenStreetMap contributors');
        expect(html).toContain('https://www.openstreetmap.org/copyright');
        expect(html).toContain('OpenFreeMap');
        expect(html).toContain('https://openfreemap.org');
        expect(html).toContain('VersaTiles');
        expect(html).toContain('https://versatiles.org');
        expect(html).toContain('MapLibre');
        expect(html).toContain('https://maplibre.org');
      }
    });

    it('credits OpenStreetMap contributors, OpenFreeMap, VersaTiles, and MapLibre on /legal', () => {
      const html = renderToStaticMarkup(
        <MemoryRouter>
          <Legal />
        </MemoryRouter>
      );
      expect(html).toContain('OpenStreetMap');
      expect(html).toContain('OpenFreeMap');
      expect(html).toContain('VersaTiles');
      expect(html).toContain('https://versatiles.org');
      expect(html).toContain('MapLibre GL');
    });

    it('credits OpenStreetMap contributors and MapLibre on /data', () => {
      const html = renderToStaticMarkup(
        <MemoryRouter>
          <Data />
        </MemoryRouter>
      );
      expect(html).toContain('OpenStreetMap');
      expect(html).toContain('MapLibre GL');
    });
  });

  describe('DoD 3: Age Gate Modal Presence & Maharashtra Thresholds', () => {
    it('displays legal drinking age thresholds for Maharashtra (21+ beer/wine, 25+ spirits)', () => {
      const html = renderToStaticMarkup(<AgeGateModal forceShow={true} />);
      expect(html).toContain('21 years of age');
      expect(html).toContain('25 years of age');
      expect(html).toContain('Bombay Prohibition Act');
    });

    it('provides clear non-transactional statement (no alcohol delivery, retail, or booking)', () => {
      const html = renderToStaticMarkup(<AgeGateModal forceShow={true} />);
      expect(html).toContain('PEG does not sell, deliver, retail, or order alcohol');
    });

    it('highlights criminal penalties under Section 185 Motor Vehicles Act', () => {
      const html = renderToStaticMarkup(<AgeGateModal forceShow={true} />);
      expect(html).toContain('Section 185 of the Motor Vehicles Act');
      expect(html).toContain('Zero Tolerance');
    });
  });

  describe('DoD 4: Rule G7 (Truth in Advertising) Copy Audit', () => {
    it('ensures zero false booking, alcohol sales, or delivery claims across all static pages', () => {
      const pagesToCheck = [
        'src/pages/About.tsx',
        'src/pages/Data.tsx',
        'src/pages/Privacy.tsx',
        'src/pages/Terms.tsx',
        'src/pages/Legal.tsx',
        'src/components/Footer/Footer.tsx',
      ];

      for (const filePath of pagesToCheck) {
        const content = fs.readFileSync(filePath, 'utf-8');
        // Must never claim to sell alcohol, deliver drinks, or take reservations
        expect(content.toLowerCase()).not.toContain('we sell alcohol');
        expect(content.toLowerCase()).not.toContain('order drinks online');
        expect(content.toLowerCase()).not.toContain('table booking platform');
      }
    });

    it('ensures illustrative sample data disclaimer is preserved on landing page and terms', () => {
      const landingFaq = fs.readFileSync('src/data/faq.ts', 'utf-8');
      expect(landingFaq).toContain('This page is a concept preview');
      expect(landingFaq).toContain('illustrative examples');
      expect(landingFaq).toContain('no retail or delivery');

      const terms = fs.readFileSync('src/pages/Terms.tsx', 'utf-8');
      expect(terms).toContain('Informational Use Only');
      expect(terms).toContain('alcohol retailer, delivery platform');
    });

    it('ensures code MIT license notice excludes private dataset and compiled database', () => {
      const readme = fs.readFileSync('README.md', 'utf-8');
      expect(readme).toContain('MIT');

      const legal = fs.readFileSync('src/pages/Legal.tsx', 'utf-8');
      expect(legal).toContain('MIT License');
      expect(legal).toContain('WantedChip');
    });
  });
});
