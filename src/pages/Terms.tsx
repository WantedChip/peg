import React from 'react';
import { Link } from 'react-router-dom';
import { PageLayout } from './PageLayout';
import styles from './PageContent.module.css';

export const Terms: React.FC = () => {
  return (
    <PageLayout>
      <article className={styles.article}>
        <header className={styles.pageHeader}>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} aria-hidden="true" />
            <span>Terms of Service · Last Updated November 2026</span>
          </div>
          <h1 className={styles.title}>Terms of Service</h1>
          <p className={styles.subtitle}>
            Please review these terms before using PEG. By accessing or using this service, you agree to
            be bound by these terms.
          </p>
        </header>

        <section className={styles.section}>
          <div className={styles.callout}>
            <div className={styles.calloutTitle}>1. Informational Use Only</div>
            <div className={styles.calloutText}>
              PEG is an independent informational and planning resource. PEG is <strong>not</strong> an
              alcohol retailer, delivery platform, bar operator, or table booking agency. We do not sell,
              deliver, broker, or serve alcoholic beverages or food, nor do we handle financial
              transactions for venues.
            </div>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>2. Adult Audience &amp; Legal Drinking Age</h2>
          <div className={styles.prose}>
            <p>
              Under the laws of Maharashtra (including the Bombay Prohibition Act, 1949 and Maharashtra
              state excise regulations), the legal age for the purchase and consumption of alcoholic
              beverages is:
            </p>
            <ul>
              <li>
                <strong>21 years of age:</strong> for mild beers, ciders, and wines.
              </li>
              <li>
                <strong>25 years of age:</strong> for spirits, hard liquor, and entry into certain
                licensed permit rooms.
              </li>
            </ul>
            <p>
              PEG is intended strictly for adults who meet the legal drinking age in the State of
              Maharashtra (or their home jurisdiction, if visiting). By accessing or using PEG, you
              affirm, warrant, and represent that you are of legal drinking age to view alcohol-related
              nightlife content. If you are under the legal drinking age, you must discontinue use of PEG
              immediately.
            </p>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>3. Disclaimer of Warranties (&ldquo;As-Is&rdquo;)</h2>
          <div className={styles.prose}>
            <p>
              While we make extraordinary efforts to maintain verified, honest, and up-to-date
              information, PEG and all content, software, and services provided through it are provided on
              an <strong>&ldquo;as is&rdquo;</strong> and <strong>&ldquo;as available&rdquo;</strong> basis
              without warranties of any kind, whether express, implied, or statutory.
            </p>
            <ul>
              <li>
                <strong>Prices and Timings:</strong> Venue opening hours, happy hour conditions, cover
                charges, and menu item prices are subject to unannounced changes by venue management.
                Always confirm critical details directly with the venue staff before ordering.
              </li>
              <li>
                <strong>Tax &amp; Split Calculations:</strong> Estimated bill totals, alcohol VAT (10%),
                food VAT (5%), and split share amounts are informational approximations. The official bill
                presented by the venue is the sole legal obligation.
              </li>
              <li>
                <strong>Route &amp; Travel Times:</strong> Travel duration estimates between crawl stops are
                calculated using static urban metrics and do not guarantee actual Mumbai traffic
                conditions, train delays, or weather impacts.
              </li>
            </ul>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>4. Limitation of Liability</h2>
          <div className={styles.prose}>
            <p>
              To the fullest extent permitted by applicable law, neither Soham (WantedChip), nor any
              contributors, developers, or affiliates shall be liable for any direct, indirect, incidental,
              special, consequential, or punitive damages arising out of or related to:
            </p>
            <ul>
              <li>Your access to, use of, or inability to access or use the application.</li>
              <li>Any conduct, service quality, food/beverage quality, or billing dispute at any third-party venue.</li>
              <li>Any personal injury, property damage, loss of license, or regulatory violation occurring during or following a night out.</li>
            </ul>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>5. Acceptable Use Policy</h2>
          <div className={styles.prose}>
            <p>You agree to use PEG only for lawful, personal, non-commercial purposes. You agree not to:</p>
            <ul>
              <li>Deploy automated bots, high-volume scrapers, or spiders against PEG or its underlying API endpoints without prior written consent.</li>
              <li>Attempt to circumvent, degrade, or overload our edge infrastructure, databases, or CDN services.</li>
              <li>Submit false, defamatory, or malicious data corrections through our feedback channels.</li>
              <li>Use PEG to encourage underage drinking, binge drinking, drink-driving, or unlawful conduct.</li>
            </ul>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>6. Responsible Conduct</h2>
          <div className={styles.prose}>
            <p>
              Enjoying Mumbai nightlife requires personal accountability. You are solely responsible for
              your safety, health, and legal compliance.
            </p>
            <p>
              <strong>Never drink and drive.</strong> Always designate a sober driver, use licensed black-and-yellow
              taxis, autorickshaws, local suburban rail, or verified ride-hailing services (e.g. Uber, Ola) to
              return home safely.
            </p>
          </div>
        </section>

        <section className={styles.section} data-testid="terms-map-attributions">
          <h2 className={styles.sectionTitle}>7. Map &amp; Data Attributions</h2>
          <div className={styles.prose}>
            <p>
              PEG&rsquo;s interactive Mumbai map relies on open geographic data, vector tile hosting, and
              open-source rendering software:
            </p>
            <ul>
              <li>
                <strong>OpenStreetMap contributors:</strong> Map geometry, road networks, parks,
                waterways, buildings, and area boundaries are &copy;{' '}
                <a
                  href="https://www.openstreetmap.org/copyright"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  OpenStreetMap contributors ↗
                </a>
                , available under the Open Database License (ODbL).
              </li>
              <li>
                <strong>OpenFreeMap:</strong> Vector map tiles are served via{' '}
                <a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">
                  OpenFreeMap ↗
                </a>{' '}
                using the OpenMapTiles schema.
              </li>
              <li>
                <strong>VersaTiles:</strong> High-zoom unmerged 3D building footprint tiles (zoom
                14+) are served via{' '}
                <a href="https://versatiles.org" target="_blank" rel="noopener noreferrer">
                  VersaTiles ↗
                </a>{' '}
                using the Shortbread schema.
              </li>
              <li>
                <strong>MapLibre:</strong> Interactive 2D/3D WebGL map rendering is powered by{' '}
                <a href="https://maplibre.org" target="_blank" rel="noopener noreferrer">
                  MapLibre GL JS ↗
                </a>{' '}
                under the 3-Clause BSD License.
              </li>
            </ul>
          </div>

          <div className={styles.actions}>
            <Link to="/app" className={styles.buttonPrimary}>
              Explore the App ↗
            </Link>
            <Link to="/privacy" className={styles.buttonOutline}>
              Privacy Policy
            </Link>
            <Link to="/legal" className={styles.buttonOutline}>
              Legal Disclaimers
            </Link>
          </div>
        </section>
      </article>
    </PageLayout>
  );
};

export default Terms;
