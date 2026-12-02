// Sources with no legitimate access route. Kept as documentation (shown on the Data sources page); nothing is scraped.
export const UNAVAILABLE_SOURCES = [
  { name: 'LinkedIn', reason: 'No public job-search API; the Jobs API is partner-only and scraping breaks its terms.' },
  { name: 'Indeed', reason: 'The Publisher/Job Search API was retired and scraping breaks its terms. Covered indirectly through Adzuna and Jooble.' },
  { name: 'Glassdoor', reason: 'No public job API for third parties. Covered indirectly through Adzuna and Jooble.' },
  { name: 'Tesla', reason: 'Its careers site sits behind bot protection that refuses automated requests (HTTP 403). Use Tesla’s own job alerts at tesla.com/careers.' },
  { name: 'Apple', reason: 'Its listings come from a page that needs a session token; Apple’s “Vancouver” is Vancouver, Washington. Use the job alerts at jobs.apple.com.' },
  { name: 'Meta', reason: 'Its careers search runs on a private GraphQL API with per-session tokens. Use the job alerts at metacareers.com.' },
  { name: 'iCIMS', reason: 'No stable public JSON feed; each tenant serves HTML pages only.' },
  { name: 'Handshake / MyExperience (SFU)', reason: 'Login-gated. Export postings manually if you want them; credentials are never stored.' },
];
