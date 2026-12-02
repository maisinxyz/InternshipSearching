// The one place to tune "My Criteria": locations, keywords, pay bar, refresh intervals, AI budget.
// Regex strings are case-insensitive and tested against posting text. Companies live in
// companies.json (boards to poll) and top_companies.json (tiers for the relocation rule).

export const criteria = {
  // ---- Role scope ------------------------------------------------------------
  roles: {
    // A posting must match one of these in its title (or employment-type field).
    types: {
      internship: ['\\bintern(ship)?s?\\b', '\\bplacement\\b', '\\bapprentice', '\\bstudent\\b'],
      coop: ['\\bco-?op\\b'],
      newGrad: [
        '\\bnew[- ]grad', '\\bnew graduate', '\\bgraduate (engineer|developer|software|program|scheme|hire)', '\\bentry[- ]level',
        '\\bjunior\\b', '\\bearly[- ]career', '\\buniversity grad', '\\bcollege grad',
      ],
    },
    // "All technical roles": the title must look technical.
    technicalTitle: [
      'engineer', 'engineering', 'developer', 'software', 'firmware', 'embedded', 'hardware', 'electrical', 'electronics?', 'mechanical',
      'mechatronics?', 'civil', 'structural', 'aerospace', 'robotics?', 'controls?', 'automation', 'manufacturing', 'devops', '\\bSRE\\b',
      'security', 'cloud', 'infrastructure', 'data', 'machine learning', '\\bAI\\b', '\\bML\\b', 'research', 'scientist', 'technician',
      'FPGA', 'ASIC', '\\bRF\\b', 'PCB', 'systems', 'network', '\\bIT\\b', 'programmer', '\\bQA\\b', 'quality', 'test', 'computer',
      'physics', 'chemical', 'materials', 'biomedical', 'technical', 'analyst', 'algorithm', 'compiler', 'kernel', 'backend', 'frontend',
      'full[- ]?stack', 'mobile', '\\biOS\\b', 'android', 'web', 'design',
    ],
    // Titles that rule a posting out (senior roles, non-technical functions).
    excludeTitle: [
      '\\b(senior|sr\\.?|staff|principal|director|vp|head of|manager|lead)\\b(?!.*\\bintern)', '\\bsales\\b', '\\bmarketing\\b', '\\brecruit',
      '\\baccount (executive|manager|development)\\b', '\\bbusiness development\\b', '\\bhuman resources\\b', '\\blegal\\b', '\\bcounsel\\b',
      '\\bcustomer success\\b', '\\bfinance\\b', '\\baccountant\\b', '\\bpayroll\\b',
    ],
  },

  // ---- Location --------------------------------------------------------------
  location: {
    home: {
      name: 'Metro Vancouver',
      places: [
        'Vancouver', 'Burnaby', 'Richmond', 'Surrey', 'Langley', 'Abbotsford', 'Coquitlam', 'New Westminster', 'North Vancouver',
        'West Vancouver', 'Delta', 'Port Coquitlam', 'Port Moody', 'Maple Ridge', 'Pitt Meadows', 'White Rock', 'Chilliwack', 'Mission',
        'Anmore', 'Belcarra', 'Bowen Island', 'Tsawwassen', 'Ladner',
      ],
      // Names shared with places elsewhere (Richmond VA, Surrey UK, ...): only count with BC / British Columbia / Canada nearby.
      ambiguousPlaces: ['Richmond', 'Surrey', 'Langley', 'Delta', 'Mission', 'White Rock'],
      aliases: ['Greater Vancouver', 'Metro Vancouver', 'Lower Mainland', 'Fraser Valley', 'Vancouver, BC', 'Vancouver, British Columbia'],
    },
    // Remote counts only when open to Canada or the world; these phrases mark it as restricted elsewhere.
    remote: {
      // Looked for in location fields and the title.
      markers: ['\\bremote\\b', 'work from home', '\\bWFH\\b', '\\bdistributed\\b', 'work from anywhere', 'telecommute'],
      // Role-specific statements: trusted even when the location field names a city.
      strictTextPatterns: ['this (role|position|internship|co-?op) (is|can be) (done )?(fully )?remote', '(fully|100%|entirely) remote (role|position|internship|co-?op)'],
      // Looked for in the description only when the location field names no real place (avoids "distributed systems" and boilerplate).
      textPatterns: ['\\b(fully|100%|entirely) remote\\b', 'remote[- ](first|position|role|opportunity|internship|work)\\b', 'this (role|position|internship) (is|can be) (done )?(fully )?remote', 'work(ing)? remotely', 'work from home'],
      openMarkers: ['\\bcanada\\b', 'worldwide', 'anywhere', '\\bglobal(ly)?\\b', 'north america'],
      restrictedMarkers: [
        '\\b(US|USA|U\\.S\\.|United States)[- ]only\\b', 'remote[ ,(:/-]+(in )?(the )?(US|USA|U\\.S\\.|United States)\\b', 'remote[ ,(:/-]+(UK|United Kingdom|EU|Europe|India|Germany|France|Australia)\\b',
        'must (be )?(located|reside|live|based|authori[sz]ed to work) in (the )?(US|USA|United States|UK|EU|Europe|India)', 'must be a (US|U\\.S\\.) (citizen|resident)',
        'only (open )?to (candidates|applicants) (in|located in) (the )?(US|United States)',
      ],
    },
    relocation: {
      // Strong evidence; the bare word "relocation" alone only counts as "unclear".
      weak: ['relocation'],
      patterns: [
        'relocation (assistance|support|package|bonus|stipend|benefit|allowance|reimbursement|provided|offered|available)',
        'housing (stipend|allowance|assistance|provided|support)', 'accommodation (provided|stipend|allowance)',
        '(travel|flight|airfare) (reimbursement|stipend|allowance|covered|provided|support)', 'we (will )?(cover|pay for|reimburse) (your )?(travel|flights?|relocation|housing)',
      ],
      negative: [
        'no relocation', 'relocation (is )?not (provided|offered|available)', 'unable to (offer|provide) relocation', 'without relocation',
        '\\b(does not|do not|doesn\'t|don\'t|will not|won\'t|cannot|not)\\s+(offer|provide|include|cover|support)\\b[^.]{0,60}(relocation|housing)', '\\bno\\b[^.]{0,30}(relocation|housing)',
      ],
    },
    visa: {
      weak: ['\\bvisas?\\b', 'sponsor', 'work permit'],
      patterns: [
        'visa sponsorship', 'sponsor(s|ing)? (a )?(work )?visas?', 'work (permit|visa) (support|assistance|sponsorship)', 'immigration (support|assistance|sponsorship)',
        '\\bTN\\b visa', '\\bH-?1B (sponsorship|visas?|transfers?)', '\\bJ-?1 (visa|sponsor)', '\\bCPT\\b', 'STEM OPT', '\\bOPT\\s*(/|and|or)\\s*CPT\\b', 'international (students|candidates) (are )?(welcome|encouraged|eligible)',
        'will (provide|offer) (visa|work permit)',
      ],
      negative: [
        '(no|not|unable to|cannot|can\\s?not|can\'t|without|won\'t|will not|do not|does not|doesn\'t|not able to)\\s.{0,120}(sponsorship|sponsor|visa)',
        '(sponsorship|visas?)\\b[^.]{0,40}\\b(not|n\'t) (available|offered|provided|supported|possible)',
        'must (already )?(be )?(legally )?(authori[sz]ed|eligible) to work',
      ],
    },
  },

  // ---- "Worth relocating" and pay ---------------------------------------------
  pay: {
    minCadPerMonth: 6500, // placeholder; tune me
    hoursPerWeek: 40, // used to turn hourly pay into monthly
    weeksPerYear: 52,
    // Used when the live rate fetch fails. CAD per 1 unit of currency; approximate, refresh occasionally.
    fallbackRatesToCad: { CAD: 1, USD: 1.38, EUR: 1.5, GBP: 1.78, AUD: 0.9, CHF: 1.6, SGD: 1.07, HKD: 0.18, JPY: 0.0092, INR: 0.0165 } as Record<string, number>,
    fxUrl: 'https://api.frankfurter.dev/v1/latest?base=CAD', // units of other currency per 1 CAD
    fxTtlHours: 24,
  },

  // ---- Scoring ---------------------------------------------------------------
  scoring: {
    technicalTitleBase: 10,
    titleWeightMultiplier: 3, // a keyword in the title counts this many times a description hit
    descriptionCharsScanned: 3000,
    tierBoost: { tier1: 8, tier2: 4 },
    semanticMaxPoints: 20, // similarity to an ideal role maps onto 0..this
    // Calibrated on 300 real postings (npm run calibrate): technical roles score ~0.58-0.68, non-technical ~0.51-0.59.
    semanticFloor: 0.56, // cosine similarity at or below this adds nothing
    semanticCeiling: 0.68, // similarity at or above this adds the max
    minScore: 10, // jobs below this are hidden by "My Criteria"
    uncertainBand: [10, 18] as [number, number], // scores inside this band may go to LLM review
    // Preferred roles get boosted, never required.
    keywords: [
      { term: 'firmware', weight: 10, category: 'firmware' },
      { term: 'embedded', weight: 10, category: 'embedded' },
      { term: 'RTOS|FreeRTOS|Zephyr', weight: 8, category: 'firmware' },
      { term: 'microcontrollers?|\\bMCU\\b', weight: 8, category: 'embedded' },
      { term: 'bare[- ]?metal', weight: 8, category: 'firmware' },
      { term: 'ESP32|STM32|Cortex-?M|\\bnRF\\d|\\bAVR\\b|PIC32|\\bTI MSP', weight: 8, category: 'embedded' },
      { term: 'C/C\\+\\+|\\bC\\+\\+|embedded C\\b|\\bC language\\b', weight: 6, category: 'low-level' },
      { term: 'device drivers?|\\bBSP\\b|bootloader|bring-?up', weight: 6, category: 'firmware' },
      { term: 'linux kernel|\\bkernel\\b|hypervisor|\\bcompilers?\\b', weight: 5, category: 'low-level' },
      { term: 'robotics?|robots?', weight: 10, category: 'robotics' },
      { term: '\\bROS ?2?\\b', weight: 8, category: 'robotics' },
      { term: 'mechatronics?|motor control|control systems?|\\bPID\\b|actuators?', weight: 6, category: 'robotics' },
      { term: 'autonom(ous|y)|\\bSLAM\\b|motion planning|perception', weight: 4, category: 'robotics' },
      { term: '\\bPCB\\b|schematic|altium|kicad|board design', weight: 6, category: 'hardware' },
      { term: 'FPGA|Verilog|VHDL|\\bRTL\\b|SystemVerilog', weight: 6, category: 'hardware' },
      { term: '\\bASIC\\b|semiconductor|silicon', weight: 5, category: 'hardware' },
      { term: '\\bSPI\\b|\\bI2C\\b|\\bUART\\b|CAN bus|\\bCAN\\b protocol|\\bBLE\\b|bluetooth low energy', weight: 5, category: 'embedded' },
      { term: 'real-?time', weight: 4, category: 'low-level' },
      { term: 'sensors?|\\bIMU\\b|\\blidar\\b|\\bradar\\b', weight: 3, category: 'hardware' },
      { term: 'computer vision|machine learning|\\bML\\b', weight: 2, category: 'software' },
      { term: 'python|typescript|react|\\bgo\\b|rust|java\\b', weight: 1, category: 'software' },
    ] as { term: string; weight: number; category: string }[],
    negativeKeywords: [
      { term: '\\b([5-9]|1\\d)\\+ years', weight: -12 },
      { term: '\\bunpaid\\b', weight: -10 },
      { term: '\\bcommission[- ]only\\b|\\bcommission\\b', weight: -6 },
      { term: '\\bsales\\b', weight: -4 },
      { term: '\\bcold call', weight: -8 },
    ] as { term: string; weight: number }[],
    // Short descriptions of the roles you want; compared by meaning, not keywords.
    idealRoles: [
      'Write C or C++ firmware for microcontrollers and embedded Linux devices: drivers, RTOS, bootloaders, sensor interfaces.',
      'Build robotics software and controls: motion planning, perception, ROS, motor control, autonomous vehicles and drones.',
      'Design and test hardware: PCB design, FPGA or ASIC development, bring-up, embedded systems validation.',
      'Low-level systems programming: operating systems, kernels, compilers, performance-critical C/C++ or Rust.',
    ],
  },

  // ---- Multi-company sources (lead lists and aggregators). Employer career boards live in companies.json. ----
  sources: {
    // Curated GitHub lists with a structured .github/scripts/listings.json. Only company, title, location, date and link are used.
    // SimplifyJobs repos declare no license; vanshb03's is MIT. We read them for personal use and never republish their data.
    github: [
      { repo: 'SimplifyJobs/Summer2027-Internships', branch: 'dev', enabled: true },
      { repo: 'SimplifyJobs/New-Grad-Positions', branch: 'dev', enabled: true },
      { repo: 'vanshb03/Summer2027-Internships', branch: 'main', enabled: true },
      { repo: 'vanshb03/New-Grad-2027', branch: 'main', enabled: true }, // MIT
      // The *2026 repos now redirect to the 2027 ones above, so they aren't listed separately.
    ],
    // Store every posting from lead sources (GitHub lists, aggregators, Discord), not only those passing My Criteria.
    // The board shows them all; the "My Criteria" preset still filters to passing ones.
    keepAllLeads: true,
    // Discord channels read by your own bot. Ids and token come from env (DISCORD_CHANNEL_IDS, DISCORD_BOT_TOKEN); see docs/discord.md.
    discord: { maxAgeDays: 30, maxPages: 10 },
    // Official aggregator APIs; each needs a free key in .env.local (ADZUNA_APP_ID + ADZUNA_APP_KEY, JOOBLE_API_KEY) and is skipped without one.
    adzuna: {
      country: 'ca',
      maxDaysOld: 30,
      pages: 2,
      queries: [{ what: 'intern software engineer', where: 'Vancouver' }, { what: 'co-op engineer', where: 'British Columbia' }, { what: 'firmware embedded intern', where: 'Canada' }, { what: 'robotics intern', where: 'Canada' }],
    },
    jooble: { queries: [{ keywords: 'intern engineer', location: 'Vancouver, BC' }, { keywords: 'co-op engineer', location: 'British Columbia' }, { keywords: 'embedded firmware intern', location: 'Canada' }] },
    // ---- Big-tech career sites ------------------------------------------------------------------------------------
    // These read the same JSON the companies' own public career pages load in your browser, at a gentle rate, for
    // personal use. They catch postings the moment they hit the career site, usually before job boards and lists pick
    // them up. Nothing here can see roles a company hasn't published. Turn any of them off with `enabled: false`.
    //
    // Workday: each run asks the site which of its location filters are in Canada and searches only those (Vancouver,
    // other Canadian cities and "Canada, Remote"). A tenant with no Canadian locations returns nothing.
    workday: {
      enabled: true,
      maxPages: 5, // 20 postings per page, per tenant
      locationPattern: 'canada|british columbia|vancouver|burnaby', // which location filters to search
      // Used only when a tenant exposes no location filters at all.
      fallbackSearches: ['intern', 'co-op', 'new grad', 'graduate'],
      // To add one: open the company's *.myworkdayjobs.com careers page; the URL gives host, tenant and site.
      tenants: [
        { key: 'nvidia', name: 'NVIDIA', host: 'nvidia.wd5.myworkdayjobs.com', tenant: 'nvidia', site: 'NVIDIAExternalCareerSite', domain: 'nvidia.com', industry: 'Semiconductors', size: 'Enterprise (10,000+)' },
        { key: 'intel', name: 'Intel', host: 'intel.wd1.myworkdayjobs.com', tenant: 'intel', site: 'External', domain: 'intel.com', industry: 'Semiconductors', size: 'Enterprise (10,000+)' },
        { key: 'marvell', name: 'Marvell', host: 'marvell.wd1.myworkdayjobs.com', tenant: 'marvell', site: 'MarvellCareers', domain: 'marvell.com', industry: 'Semiconductors', size: 'Large (1,001–10,000)' },
        { key: 'salesforce', name: 'Salesforce', host: 'salesforce.wd12.myworkdayjobs.com', tenant: 'salesforce', site: 'External_Career_Site', domain: 'salesforce.com', industry: 'Software', size: 'Enterprise (10,000+)' },
      ],
    },
    // Eightfold "PCSX" career sites (Microsoft, Qualcomm). They rate-limit hard, so they're polled slowly and only for
    // student / early-career searches in Canada.
    eightfold: {
      enabled: true,
      location: 'Canada',
      queries: ['intern', 'co-op', 'new grad', 'university graduate'],
      pageSize: 20,
      maxPages: 3,
      requestGapMs: 3000, // extra pause between requests to the same site
      tenants: [
        { key: 'microsoft', name: 'Microsoft', host: 'apply.careers.microsoft.com', domain: 'microsoft.com', industry: 'Software', size: 'Enterprise (10,000+)' },
        { key: 'qualcomm', name: 'Qualcomm', host: 'careers.qualcomm.com', domain: 'qualcomm.com', industry: 'Semiconductors', size: 'Enterprise (10,000+)' },
      ],
    },
    // amazon.jobs search (Amazon and AWS), Canadian postings only.
    amazon: { enabled: true, country: 'CAN', queries: ['intern', 'co-op', 'new grad', 'university'], pageSize: 100, maxPages: 3 },
    // Google careers (Google, DeepMind, Waymo, Wing...) for Canada at the intern and early-career levels.
    // The job list is read from data embedded in the public results page, so a redesign of that page can break it.
    google: { enabled: true, location: 'Canada', levels: ['INTERN_AND_APPRENTICE', 'EARLY'], maxPages: 3 },
  },

  // ---- Refresh and scheduling ---------------------------------------------------
  schedule: {
    defaultIntervalMin: 360, // 6 hours
    perType: {
      greenhouse: 30, lever: 30, ashby: 30, workable: 30, smartrecruiters: 30, github: 30, adzuna: 720, jooble: 720, discord: 5,
      workday: 60, amazon: 30, google: 60, eightfold: 120, // big-tech career sites
    } as Record<string, number>,
    staleAfterIntervals: 3, // a source is "stale" when not refreshed within this many intervals
    closeAfterMisses: 3, // consecutive successful runs a posting must be absent before it's closed
    staleJobDays: 90, // postings older than this (by posted date) are dropped from My Criteria
    perDomainDelayMs: 400, // minimum gap between requests to the same host
    jitterMs: 300, // random extra delay on top
    maxRetries: 3,
    requestTimeoutMs: 30_000,
  },

  // ---- AI (Gemini) ----------------------------------------------------------------
  ai: {
    reviewModel: 'gemini-3.5-flash-lite', // override with GEMINI_MODEL; verified against the live models list on 2026-11-06
    embeddingModel: 'gemini-embedding-001', // override with GEMINI_EMBEDDING_MODEL
    embeddingDims: 768,
    tokenBudgetPerRun: 60_000, // LLM stage stops once this is spent; scoring falls back to keywords + similarity
    reviewBatchSize: 8,
    snippetChars: 800,
    embedChars: 700, // title + condensed description sent for embedding
    embedBatchSize: 25,
    embedMaxPerRun: 200, // new texts embedded per run; the rest are picked up on later runs (npm run enrich -- --all for a full backfill)
    embedTokensPerMinute: 20_000, // stay under the API's per-minute token quota (free tier: 30k)
    generateMinGapMs: 4_500, // spacing between review calls (free tier allows roughly 15 per minute)
  },

  // ---- Alerts -----------------------------------------------------------------------
  // Alerts are built on the Alerts page (/searches). Delivery: the in-app bell always; push via ntfy when NTFY_TOPIC is
  // set; email via Resend when RESEND_API_KEY + ALERT_FROM_EMAIL + ALERT_TO_EMAIL are set. See docs/notifications.md.
  alerts: {
    timezone: 'America/Vancouver', // daily digests and quiet hours use this clock, wherever the server runs
    digestHour: 8, // daily-digest alerts go out once a day, on the first check at or after this hour
    maxPushesPerPass: 5, // more new matches than this in one check are sent as a single summary push
    maxAgeHours: 48, // matches older than this are never pushed or emailed (e.g. after turning a channel on)
  },
};

export type Criteria = typeof criteria;
