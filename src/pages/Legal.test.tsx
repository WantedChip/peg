import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import Legal from './Legal';

describe('Legal & Disclaimers Page (v0.9.3)', () => {
  const renderLegal = () =>
    renderToStaticMarkup(
      <MemoryRouter>
        <Legal />
      </MemoryRouter>
    );

  it('renders the standard legal disclaimer in a prominent callout', () => {
    const html = renderLegal();

    expect(html).toContain('data-testid="legal-standard-disclaimer"');
    expect(html).toContain('Standard Legal Disclaimer');
    expect(html).toContain(
      'Prices are indicative and may vary by venue. Timings and dry days can change. Please confirm with the venue. Drink responsibly; never drink and drive.'
    );
  });

  it('displays public health notices and Maharashtra legal drinking age', () => {
    const html = renderLegal();

    expect(html).toContain('Public Health &amp; Responsible Drinking Notice');
    expect(html).toContain('Alcohol consumption is injurious to health');
    expect(html).toContain('Age of Majority in Maharashtra');
    expect(html).toContain('21 years for mild beer and wine');
    expect(html).toContain('25 years for spirits and hard liquor');
    expect(html).toContain('Bombay Prohibition Act');
  });

  it('displays Section 185 Motor Vehicles Act drunk driving warning and emergency contacts', () => {
    const html = renderLegal();

    expect(html).toContain('Section 185 of the Motor Vehicles Act');
    expect(html).toContain('Zero Tolerance for Drinking and Driving');
    expect(html).toContain('Mumbai Police Control Room: 100 / 112');
    expect(html).toContain('Emergency Medical &amp; Ambulance Services: 108');
  });

  it('credits all mapping and open technology contributors', () => {
    const html = renderLegal();

    expect(html).toContain('OpenStreetMap');
    expect(html).toContain('Open Database License (ODbL)');
    expect(html).toContain('MapLibre GL');
    expect(html).toContain('OpenFreeMap');
    expect(html).toContain('Open Typography');
    expect(html).toContain('SIL Open Font License');
  });

  it('contains MIT open-source license notice and trademark statement', () => {
    const html = renderLegal();

    expect(html).toContain('MIT License');
    expect(html).toContain('Copyright');
    expect(html).toContain('WantedChip');
    expect(html).toContain('Independent Project &amp; Trademark Notice');
  });

  it('summarizes high-level data provenance and links to /data', () => {
    const html = renderLegal();

    expect(html).toContain('data-testid="legal-data-provenance"');
    expect(html).toContain('Data Provenance &amp; Verification Overview');
    expect(html).toContain('Strict Zero Fabrication (Rule G1)');
    expect(html).toContain('href="/data"');
  });
});
