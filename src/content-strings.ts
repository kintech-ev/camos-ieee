const city = "Split";
const country = "Croatia";
const organizerUrl = "https://www.kintech-ev.de/";

export const authorGuidelines = {
  introduction: [
    "Authors are invited to submit original research papers within the scientific scope of CAMoS 2027.",
    "Manuscripts should be prepared using the standard IEEE conference paper format. Authors using LaTeX should select the conference mode of the IEEE template and follow the formatting instructions provided by IEEE.",
    "Authors should preserve the template's formatting, including margins, fonts, column layout, headings and references, and remove all instructional placeholder text before submission.",
  ],
  templateDownloadLabel: "Download IEEE Conference LaTeX Template (.zip)",
  officialTemplatesLabel:
    "Official IEEE Conference Templates and Authoring Instructions",
  submission:
    "Papers should be submitted through the CAMoS 2027 EasyChair platform:",
};

export const specialSessions = {
  title: "Call for Special Sessions",
  introduction:
    "CAMoS 2027 invites researchers and professionals to propose Special Sessions addressing emerging research topics related to Connectivity, Automation and Mobile Systems.",
  requirementsLead: "Special Session proposals should include:",
  requirements: [
    "Proposed session title;",
    "Names, affiliations and contact details of the organizers;",
    "Description, objectives and scientific scope of the session;",
    "List of topics of interest;",
    "Expected number of contributions, preferably five or more papers;",
    "Preliminary list of expected contributions, if available;",
    "Short biographies of the organizers.",
  ],
  submission: "Proposals should be submitted by email to:",
  review:
    "All papers submitted to Special Sessions will be subject to the conference peer-review process.",
};

export const earlyBirdNotice = {
  title: "Secure your Super Early Bird rate",
  beforeEmail:
    "Authors interested in securing the Super Early Bird registration rate may send their preliminary paper title, abstract and list of authors to",
  afterEmail:
    "before the applicable deadline. The title, abstract and list of authors may be updated later.",
};

export const conference = {
  shortName: "CAMoS 2027",
  name: "International Conference on Connectivity, Automation and Mobile Systems",
  dates: "2–6 August 2027",
  startDate: "2027-08-02",
  endDate: "2027-08-06",
  city,
  country,
  location: `${city}, ${country}`,
  format: "Hybrid conference",
  formatShort: "Hybrid",
  organizer: "KINTECH",
  organizerLogoPath: "/assets/kintech.png",
  organizerUrl,
  contactEmail: "camos@kintech-ev.de",
  submissionUrl: "https://easychair.org/cfp/camos2027",
  tagline:
    "Connecting physical and digital worlds through connectivity, automation and mobile systems.",
  summary:
    "CAMoS 2027 brings together research, engineering and practice across connectivity, automation and mobile systems, with a deliberate focus on how physical and digital systems increasingly interact.",
};

export const supportingInstitutions = [
  { name: "IEEE", file: "ieee_logo.svg" },
  { name: "IEEE Croatia Section", file: "ieee-croatia.jpg" },
  { name: "Universidade Federal do Ceará (UFC)", file: "ufc.png" },
  { name: "Halmstad University", file: "halmstad-university.svg" },
  {
    name: "Future Industry Research Programme (FIRP)",
    file: "future-industry-research-programme.jpeg",
  },
  { name: "Politecnico di Milano", file: "politecnico-di-milano.png" },
];

export const authorResources = {
  latexTemplatePath: "/assets/conference-latex-template.zip",
  ieeeTemplatesUrl:
    "https://www.ieee.org/conferences/publishing/templates.html",
};

export const navigation = [
  { label: "Home", href: "/" },
  { label: "Call for Papers", href: "/call-for-papers" },
  { label: "Themes", href: "/#themes" },
  { label: "Organization", href: "/organization" },
  { label: "Venue & Registration", href: "/venue-registration" },
];

export const quickLinks = [
  { label: "Call for Papers", href: "/call-for-papers" },
  { label: "Scientific Themes", href: "/#themes" },
  { label: "Organization", href: "/organization" },
  { label: "Venue & Registration", href: "/venue-registration" },
];

export const themes = [
  {
    slug: "connectivity",
    label: "Connectivity",
    accent: "connectivity",
    chair: "Prof. Dr.-Ing. João Paulo Javidi da Costa",
    lead: "The foundation connecting physical and digital ecosystems.",
    description:
      "In the physical domain, connectivity links sensors, actuators, machines, robots, vehicles, infrastructure and people. In the digital domain, it links software systems, services, digital twins, virtual environments, data spaces and intelligent or autonomous agents.",
    bridge:
      "Physical–digital connectivity bridges both domains, allowing connected sensing to update digital representations and digital decisions to influence physical processes through actuators and control systems.",
  },
  {
    slug: "automation",
    label: "Automation",
    accent: "automation",
    chair: "Prof. Dr. Edison Pignaton de Freitas",
    lead: "From physical systems to autonomous digital processes.",
    description:
      "Automation spans physical systems such as robots, production machinery, autonomous vehicles and building systems, as well as virtual automation through software agents, automated workflows, simulations and autonomous digital entities.",
    bridge:
      "Cyber-physical automation connects both domains: decisions in digital environments influence physical processes, while physical systems continuously update their digital counterparts.",
  },
  {
    slug: "mobile-systems",
    label: "Mobile Systems",
    accent: "mobile-systems",
    chair: "Dr.-Ing. habil. Tai Fei (Interim Professor)",
    lead: "Connected systems operating across physical and virtual environments.",
    description:
      "Mobile systems include connected vehicles, robots and devices operating in physical space, as well as software agents and representations moving through digital twins, immersive environments and telepresence systems.",
    bridge:
      "CAMoS examines how mobile systems depend on intelligent, connected and interoperable infrastructure.",
  },
];

export const scopeGroups = [
  {
    title: "Connectivity, Communications and Networks",
    items: [
      "5G/6G, beyond-5G, future Internet and ubiquitous connectivity",
      "V2X, C-V2X and cooperative communications",
      "IoT/IIoT, sensor networks, LPWAN and satellite connectivity",
      "Edge, fog and cloud computing; distributed intelligence",
      "Software-defined networking, network slicing and Open RAN",
      "QoS/QoE, reliability, spectrum and network management",
      "Cybersecurity, privacy, trust, identity and secure protocols",
    ],
  },
  {
    title: "Automation, Control and Robotics",
    items: [
      "Control theory, estimation, optimization and decision systems",
      "Industrial automation, process control and smart manufacturing",
      "Robotics, cobots, human–robot interaction and multi-agent systems",
      "Autonomous systems, embedded control and real-time computing",
      "Digital twins, cyber-physical systems and simulation",
      "Sensing, machine vision, instrumentation and metrology",
      "Functional safety, verification, resilience and certification",
    ],
  },
  {
    title: "Mobile Systems, Vehicles and Transportation",
    items: [
      "Electric, autonomous, connected and cooperative vehicles",
      "Intelligent transport, traffic management and smart logistics",
      "Road, rail, maritime, aviation, drones and micromobility",
      "Mobility-as-a-Service, public transport and fleet operations",
      "Perception, localization, mapping, planning and decision-making",
      "Vehicle dynamics, control, testing, simulation and digital twins",
      "Virtual mobility, telepresence and navigation in immersive environments",
    ],
  },
  {
    title: "AI, Data and Intelligent Systems",
    items: [
      "Machine learning, deep learning and reinforcement learning",
      "Generative, foundation and multimodal models; edge AI",
      "Data fusion, knowledge graphs, reasoning and decision support",
      "Explainable, trustworthy, safe and responsible AI",
      "Federated, continual and privacy-preserving learning",
      "Synthetic data, datasets, benchmarks and reproducible research",
      "Autonomous agents and digital entities",
    ],
  },
  {
    title: "Energy, Infrastructure and Sustainability",
    items: [
      "Smart grids, microgrids, renewables and power electronics",
      "Electrification, storage, hydrogen and charging infrastructure",
      "Smart cities, buildings, factories, ports, airports and campuses",
      "Energy-aware automation, communications and mobility",
      "Resilient infrastructure, climate adaptation and disaster response",
      "Green communications, carbon-aware computing and sustainable AI",
    ],
  },
  {
    title: "Applications, Standards and Emerging Topics",
    items: [
      "Connected autonomous systems and cooperative perception",
      "Industrial, service, agricultural and construction robotics",
      "Aerospace, maritime, space and remote autonomous platforms",
      "Testbeds, living labs, open-source tools and engineering education",
      "Standards, interoperability, regulation, economics and policy",
      "Ethics, inclusion, societal impact and human-centered engineering",
    ],
  },
];

export const submissionCategories = [
  {
    title: "Full Research Papers",
    description: "Mature original research and validated systems.",
  },
  {
    title: "Short / Work-in-Progress Papers",
    description: "Novel ideas, preliminary results and emerging work.",
  },
  {
    title: "Industry & Application Papers",
    description:
      "Deployments, case studies, lessons learned and technology transfer.",
  },
  {
    title: "Data, Benchmark & Systems Papers",
    description:
      "Reusable datasets, testbeds, tools, platforms and evaluation methods.",
  },
  {
    title: "Demos, Posters & Doctoral Forum",
    description: "Demonstrations, posters and doctoral research presentations.",
  },
  {
    title: "Special Sessions, Workshops & Tutorials",
    description: "Focused proposals for emerging or interdisciplinary areas.",
  },
];

// Supplied CAMoS 2027 fee matrix (poster version, supersedes the earlier table).
// Amounts are integer EUR minor units (cents) so no rounding happens in display
// code. Category and period IDs are stable: pages, tables and the content guard
// index them by ID, never by label.
export const registrationPeriods = [
  { id: "superEarlyBird", label: "Super early bird", until: "2027-03-15" },
  { id: "earlyBird", label: "Early bird", until: "2027-05-10" },
  { id: "late", label: "Late", until: "2027-08-01" },
  { id: "onSite", label: "On-site", until: null },
] as const;

export const registrationCategories = [
  {
    id: "author",
    label: "Full author",
    description: "For authors attending the conference.",
    fees: {
      superEarlyBird: 40000,
      earlyBird: 45000,
      late: 56000,
      onSite: 60000,
    },
  },
  {
    id: "student-author",
    label: "Full student author",
    description: "For student authors; student evidence may be required.",
    fees: {
      superEarlyBird: 40000,
      earlyBird: 45000,
      late: 56000,
      onSite: 60000,
    },
  },
  {
    id: "regular",
    label: "Full regular",
    description: "For delegates attending without an author registration.",
    fees: {
      superEarlyBird: 40000,
      earlyBird: 45000,
      late: 56000,
      onSite: 60000,
    },
  },
  {
    id: "student",
    label: "Student (non-author)",
    description: "For students attending without an author registration.",
    fees: {
      superEarlyBird: 20000,
      earlyBird: 23000,
      late: 28500,
      onSite: 32500,
    },
  },
  {
    id: "online",
    label: "Online participation",
    description: "For delegates participating remotely.",
    fees: {
      superEarlyBird: 20000,
      earlyBird: 22500,
      late: 28000,
      onSite: 30000,
    },
  },
] as const;

// Derived, never typed twice: the cap and the online super-early price are read
// off the catalogue so a price edit cannot leave the principles out of date.
const allFees = registrationCategories.flatMap((category) =>
  Object.values(category.fees),
);
const onlineCategory = registrationCategories.find(
  (category) => category.id === "online",
)!;

export const registrationHighlights = {
  maxFee: Math.max(...allFees),
  onlineSuperEarly: onlineCategory.fees.superEarlyBird,
} as const;

export const registration = {
  currency: "EUR",
  status: "not-open",
  statusLabel: "Registration not open",
  feeStatusLabel: "Fees proposed",
  scheduleStatusLabel: "Approval pending",
  paymentLabel: "Not available",
  amountNote: "All amounts in EUR.",
  scheduleDisclaimer:
    "Proposed registration periods, subject to organizing committee approval. Conference dates are confirmed; the opening date, exact cutoff times and inclusivity remain to be approved.",
  paymentNote:
    "Payment and the official registration link are not available on this site. Paper submission remains separate from conference registration.",
  onlineNote:
    "Online participation is priced at 50% of the corresponding full registration fee.",
  publicationNote:
    "IEEE publication costs are planned to be included in the registration fees, subject to sponsorship approval.",
  eligibilityNote:
    "Women and Ukrainian researchers who are first authors pay the student (non-author) fee for the applicable period, subject to organizing committee approval. No additional discount or stacking is implied, and eligibility is not verified or collected on this site.",
  cancellationNote:
    "Payment options and cancellation policy will be announced after organizing committee approval.",
} as const;

export const registrationFaq = [
  {
    title: "Paper submissions",
    body: "Paper submission and scientific review take place on EasyChair. Conference registration is separate.",
    link: { label: "Visit EasyChair CFP", href: conference.submissionUrl },
  },
  { title: "Fee reductions", body: registration.eligibilityNote, link: null },
  {
    title: "Payment & cancellation",
    body: registration.cancellationNote,
    link: null,
  },
  { title: "Publication", body: registration.publicationNote, link: null },
] as const;

export const formatFee = (minorUnits: number): string => `€${minorUnits / 100}`;

export const formatDeadline = (isoDate: string): string =>
  new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

export const statusFacts = {
  submissionPortal: "EasyChair CFP available",
  reviewLabel: "Rolling review and notification",
  reviewProcess: "CAMoS 2027 adopts a rolling review and notification process.",
  reviewEstimate:
    "Authors can expect to receive a decision approximately one month after submission.",
  publicationTitle: "IEEE Xplore Publication",
  publication:
    "Accepted papers will be submitted for inclusion in IEEE Xplore, subject to meeting IEEE Xplore’s scope and quality requirements.",
  awards: "Best Paper Awards are planned across thematic areas.",
  support:
    "Registration-fee reductions of up to 50% may be granted to objectively justified and demonstrably under-represented groups. Eligibility, scope and evidence requirements will be documented and published transparently before registration opens. Discounts will not be cumulative.",
  journal:
    "Selected CAMoS papers of particularly high scientific quality may be invited to submit a substantially extended version to the separate KINTECH Journal initiative. Any associated registration-fee waiver or reimbursement will be governed by the final published rules.",
};

export const importantUpdates = [
  {
    date: "December 2026",
    title: statusFacts.publicationTitle,
    body: statusFacts.publication,
  },
  {
    date: "December 2026",
    title: "IEEE Conference Paper Template",
    body: "The official IEEE Conference LaTeX template is available in the Call for Papers section.",
    requiresTemplate: true,
  },
  {
    date: "Confirmed",
    title: statusFacts.reviewLabel,
    body: `${statusFacts.reviewProcess} ${statusFacts.reviewEstimate}`,
  },
  {
    date: "Available",
    title: "Paper submission CFP available",
    body: "The EasyChair CFP link is available. Conference registration remains separate; final registration dates, payment arrangements and venue details are still to be announced.",
  },
];
