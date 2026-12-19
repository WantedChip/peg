import React from 'react';
import { Link } from 'react-router-dom';
import { PageLayout } from './PageLayout';
import styles from './PageContent.module.css';

export const Privacy: React.FC = () => {
  return (
    <PageLayout>
      <article className={styles.article}>
        <header className={styles.pageHeader}>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDotGreen} aria-hidden="true" />
            <span>Privacy Policy · Last Updated November 2026</span>
          </div>
          <h1 className={styles.title}>Privacy by Architecture</h1>
          <p className={styles.subtitle}>
            PEG collects zero personal data, uses zero tracking cookies, and runs geolocation entirely on
            your device.
          </p>
        </header>

        <section className={styles.section}>
          <p className={styles.lead}>
            We believe that a tool helping you explore your city should never track your movements, record
            your identity, or sell your habits to advertisers. Privacy in PEG is not an afterthought or a
            convoluted legal disclaimer—it is an architectural guarantee.
          </p>

          <div className={styles.calloutGreen}>
            <div className={styles.calloutTitle}>The Privacy TL;DR</div>
            <div className={styles.calloutText}>
              No accounts. No passwords. No email collection. No tracking cookies. No third-party ad
              trackers. Your GPS coordinates never leave your phone.
            </div>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Zero Personal Data Collection</h2>
          <div className={styles.prose}>
            <p>
              PEG does not require, invite, or support user registration. When you use PEG:
            </p>
            <ul>
              <li>We do not ask for your name, email address, phone number, or social media handles.</li>
              <li>We do not assign you a permanent tracking identifier or hardware fingerprint.</li>
              <li>We do not record what venues you view, what crawl routes you generate, or how much you spend.</li>
            </ul>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Cookieless Architecture</h2>
          <div className={styles.prose}>
            <p>
              PEG uses <strong>zero tracking cookies</strong> and <strong>zero advertising pixels</strong>:
            </p>
            <ul>
              <li>
                <strong>No Third-Party Analytics:</strong> We do not embed Google Analytics, Meta Pixel,
                ByteDance trackers, or commercial marketing SDKs.
              </li>
              <li>
                <strong>Local Storage Only:</strong> Ephemeral preferences (such as your preferred default
                neighborhood, selected map filter, or dark mode toggle) are saved exclusively in your
                browser&rsquo;s <code>localStorage</code>. This data never leaves your device and can be
                cleared anytime by wiping your browser site data.
              </li>
            </ul>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>On-Device Geolocation</h2>
          <div className={styles.prose}>
            <p>
              When you use the &ldquo;Near Me&rdquo; or spatial sorting features in PEG:
            </p>
            <ul>
              <li>
                Your device requests access to location services via the standard browser Geolocation API.
              </li>
              <li>
                <strong>Processing stays 100% on-device:</strong> The Haversine distance calculations and
                nearest-venue ranking happen in client-side JavaScript inside your browser.
              </li>
              <li>
                <strong>Zero server logging:</strong> Your geographic latitude and longitude coordinates are
                never sent to our Cloudflare Worker backend or logged into server access logs.
              </li>
            </ul>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Share Links &amp; URL Hash Privacy</h2>
          <div className={styles.prose}>
            <p>
              When you create a crawl itinerary or split a bill and click &ldquo;Share Link&rdquo;, PEG encodes
              the itinerary configuration into a compressed URL hash fragment (the part of the URL after the
              <code>#</code> symbol).
            </p>
            <p>
              Per internet standard RFC 3986, URL hash fragments are strictly client-side and are{' '}
              <strong>never transmitted across the network to web servers</strong>. When your friend opens
              the link, their browser decodes the plan locally without our backend ever seeing the details.
            </p>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Edge Infrastructure &amp; Technical Logs</h2>
          <div className={styles.prose}>
            <p>
              PEG is hosted on Cloudflare&rsquo;s global edge network (Cloudflare Pages and Workers). Like all
              web servers, transient network-level connection metadata (such as IP address, HTTP user-agent,
              and request timestamp) may be briefly processed by Cloudflare for DDoS protection and network
              security purposes.
            </p>
            <p>
              We do not inspect, retain, or correlate these edge logs to reconstruct user browsing profiles.
            </p>
          </div>
        </section>

        <section className={styles.section} data-testid="privacy-map-attributions">
          <h2 className={styles.sectionTitle}>Third-Party Map Tiles &amp; Attributions</h2>
          <div className={styles.prose}>
            <p>
              When displaying the interactive map, your browser fetches public vector map tiles directly
              without cookies, user identifiers, or tracking pixels:
            </p>
            <ul>
              <li>
                <strong>OpenFreeMap:</strong> Vector tiles are delivered by{' '}
                <a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">
                  OpenFreeMap ↗
                </a>
                .
              </li>
              <li>
                <strong>VersaTiles:</strong> High-zoom 3D building footprint tiles (zoom 14+) are
                delivered by{' '}
                <a href="https://versatiles.org" target="_blank" rel="noopener noreferrer">
                  VersaTiles ↗
                </a>
                .
              </li>
              <li>
                <strong>OpenStreetMap contributors:</strong> Underlying map data is &copy;{' '}
                <a
                  href="https://www.openstreetmap.org/copyright"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  OpenStreetMap contributors ↗
                </a>{' '}
                (Open Database License).
              </li>
              <li>
                <strong>MapLibre:</strong> Map tiles and styles are rendered client-side using{' '}
                <a href="https://maplibre.org" target="_blank" rel="noopener noreferrer">
                  MapLibre GL JS ↗
                </a>{' '}
                (3-Clause BSD License).
              </li>
            </ul>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Contact Us</h2>
          <div className={styles.prose}>
            <p>
              If you have any questions or concerns regarding this privacy policy or our open-source
              architecture, please reach out via GitHub:
            </p>
            <ul>
              <li>
                GitHub Repository:{' '}
                <a
                  href="https://github.com/WantedChip/peg"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  github.com/WantedChip/peg ↗
                </a>
              </li>
              <li>
                Bug Reports &amp; Feature Requests:{' '}
                <a
                  href="https://github.com/WantedChip/peg/issues/new/choose"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open a GitHub Issue ↗
                </a>
              </li>
              <li>
                Pull Requests:{' '}
                <a
                  href="https://github.com/WantedChip/peg/pulls"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Submit a Pull Request ↗
                </a>
              </li>
              <li>
                Security Vulnerabilities (Private):{' '}
                <a
                  href="https://github.com/WantedChip/peg/security/advisories/new"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  GitHub Security Advisories ↗
                </a>
              </li>
            </ul>
          </div>

          <div className={styles.actions}>
            <Link to="/app" className={styles.buttonPrimary}>
              Open App ↗
            </Link>
            <Link to="/terms" className={styles.buttonOutline}>
              Terms of Service
            </Link>
            <Link to="/legal" className={styles.buttonOutline}>
              Legal &amp; Disclaimers
            </Link>
          </div>
        </section>
      </article>
    </PageLayout>
  );
};

export default Privacy;
