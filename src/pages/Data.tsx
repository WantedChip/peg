import React from 'react';
import { Link } from 'react-router-dom';
import { PageLayout } from './PageLayout';
import styles from './PageContent.module.css';

export const Data: React.FC = () => {
  return (
    <PageLayout>
      <article className={styles.article}>
        <header className={styles.pageHeader}>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDotGreen} aria-hidden="true" />
            <span>Data Methodology &amp; Provenance</span>
          </div>
          <h1 className={styles.title}>Truth in Every Pint</h1>
          <p className={styles.subtitle}>
            How PEG extracts, verifies, audits, and maintains nightlife data across Mumbai without
            fabrication.
          </p>
        </header>

        <section className={styles.section}>
          <p className={styles.lead}>
            Inaccurate data ruins evenings. Arriving at a bar to find it closed, discovering happy hour
            ended an hour earlier than claimed, or receiving a bill inflated by unexpected taxes is a
            universal frustration. Here is how our data pipeline guarantees transparency and honesty.
          </p>

          <div className={styles.calloutGreen}>
            <div className={styles.calloutTitle}>The Zero-Fabrication Rule (G1)</div>
            <div className={styles.calloutText}>
              Missing data is explicitly represented as <code>null</code>. A missing price, missing
              timing, or unconfirmed happy hour is correct; a fabricated or estimated number is treated
              as a critical system bug.
            </div>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>The Multi-Stage Pipeline</h2>
          <div className={styles.prose}>
            <p>
              PEG runs a multi-stage data curation pipeline designed to extract, corroborate, and
              reconcile venue information before it ever reaches the application:
            </p>
          </div>

          <div className={styles.grid}>
            <div className={styles.card}>
              <div className={styles.cardEyebrow}>Stage S0 · Geographic Seed</div>
              <h3 className={styles.cardTitle}>Overpass OSM Extraction</h3>
              <p className={styles.cardText}>
                Queries OpenStreetMap for licensed bars, pubs, permit rooms, and microbreweries within
                our 16 defined Mumbai Metropolitan Region (MMR) boundary polygons.
              </p>
            </div>

            <div className={styles.card}>
              <div className={styles.cardEyebrow}>Stage S1 · Field Extraction</div>
              <h3 className={styles.cardTitle}>Candidate Ingestion</h3>
              <p className={styles.cardText}>
                Extracts opening hours, indicative pint prices (domestic lager, craft draft), happy hour
                windows, and entry policies from verified public menus, social announcements, and receipts.
              </p>
            </div>

            <div className={styles.card}>
              <div className={styles.cardEyebrow}>Stage S2 · Dual Blind Check</div>
              <h3 className={styles.cardTitle}>Independent Corroboration</h3>
              <p className={styles.cardText}>
                Secondary verification passes check extracted facts against a second independent source.
                If sources disagree, the fact is flagged rather than averaged.
              </p>
            </div>

            <div className={styles.card}>
              <div className={styles.cardEyebrow}>Stage S3 &amp; S4 · Adjudication</div>
              <h3 className={styles.cardTitle}>Quarantine &amp; Reconciliation</h3>
              <p className={styles.cardText}>
                Unresolved discrepancies enter a quarantine review queue. Facts are either verified with a
                direct on-the-ground check or discarded.
              </p>
            </div>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Provenance Tracking on Every Fact</h2>
          <div className={styles.prose}>
            <p>
              In PEG, every published venue attribute carries auditable provenance metadata. You can inspect
              where the data came from and exactly how fresh it is:
            </p>
          </div>

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Field</th>
                  <th>Description</th>
                  <th>Allowed Values</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><code>source_type</code></td>
                  <td>The origin class of the verified observation</td>
                  <td><code>menu_photo</code>, <code>receipt</code>, <code>field_visit</code>, <code>official_handle</code>, <code>osm</code></td>
                </tr>
                <tr>
                  <td><code>source_ref</code></td>
                  <td>Auditable permalink, photo hash, or archival capture identifier</td>
                  <td>Canonical string or archival URL</td>
                </tr>
                <tr>
                  <td><code>verified_at</code></td>
                  <td>Exact UTC timestamp of when the fact was confirmed</td>
                  <td>ISO 8601 string (e.g. <code>2026-11-20T14:30:00Z</code>)</td>
                </tr>
                <tr>
                  <td><code>status</code></td>
                  <td>Current confidence tier of the record</td>
                  <td><code>verified</code>, <code>provisional</code>, <code>stale</code></td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Attributions &amp; Data Sources</h2>
          <div className={styles.prose}>
            <p>
              We gratefully acknowledge the following data providers and open initiatives:
            </p>
            <ul>
              <li>
                <strong>OpenStreetMap:</strong> Map tiles and geographic data are &copy; OpenStreetMap
                contributors, licensed under the Open Database License (ODbL).
              </li>
              <li>
                <strong>MapLibre GL:</strong> Hardware-accelerated map rendering and interactive coverage
                layers.
              </li>
              <li>
                <strong>Community Volunteers:</strong> Local Mumbaikars who photograph menu boards, share
                itemized receipts, and flag venue closures.
              </li>
            </ul>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>How to Submit Corrections</h2>
          <div className={styles.prose}>
            <p>
              Menus update, craft taprooms rotate kegs, and happy hour rules change. If you spot a price that
              differs from your bill or a venue that has modified its timings, please help us fix it:
            </p>
            <ol>
              <li>
                <strong>In-App Flagging:</strong> On any venue card in the <Link to="/app">Explore app</Link>,
                click the <em>&ldquo;Suggest a Correction&rdquo;</em> button to submit updated hours or
                prices.
              </li>
              <li>
                <strong>GitHub Issues &amp; Pull Requests:</strong> File a{' '}
                <a
                  href="https://github.com/WantedChip/peg/issues/new?template=data_issue.yml"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Venue / Data Issue ↗
                </a>{' '}
                or open a{' '}
                <a
                  href="https://github.com/WantedChip/peg/pulls"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Pull Request ↗
                </a>{' '}
                on our public repository with a photo or link to the current menu or bill.
              </li>
            </ol>
            <p>
              All community submissions undergo blind review and provenance attachment before being published
              to production.
            </p>
          </div>

          <div className={styles.actions}>
            <Link to="/app" className={styles.buttonPrimary}>
              Go to App &amp; Explore ↗
            </Link>
            <Link to="/about" className={styles.buttonOutline}>
              About PEG
            </Link>
            <Link to="/privacy" className={styles.buttonOutline}>
              Privacy Policy
            </Link>
          </div>
        </section>
      </article>
    </PageLayout>
  );
};

export default Data;
