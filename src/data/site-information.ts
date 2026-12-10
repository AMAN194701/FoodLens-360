type Section = { title: string; text: string; links?: readonly (readonly [string, string])[] };

export type InformationPage = {
  path: string;
  title: string;
  intro: string;
  sections: readonly Section[];
  review?: boolean;
  faq?: boolean;
  icon?: string;
};

type InformationGroup = { title: string; pages: readonly InformationPage[] };

const project = 'https://github.com/AMAN194701/FoodLens-360';
const section = (title: string, text: string, links?: Section['links']): Section => ({ title, text, links });
const social = (path: string, title: string, icon: string): InformationPage => ({
  path, title, icon, intro: `FoodLens 360 has no verified public account on ${title}.`,
  sections: [section('Project updates', 'Use the project repository for development information. This page does not identify or endorse similarly named accounts.', [['Project on GitHub', project], ['Contact us', '/contact']])],
});

export const informationGroups: readonly InformationGroup[] = [
  { title: 'Company', pages: [
    { path: '/about', title: 'About us', intro: 'FoodLens 360 is a packaged-food label reader in development.',
      sections: [section('What you can use today', 'Scan photos of one packaged product. Review readable nutrition, ingredients and package warnings with their original evidence. Use local profiles to highlight the goals and allergies that matter to your household.', [['Open Food Scanner', '/scanner']]),
        section('What is in preview', 'The grocery basket uses saved products and prices you enter. Nutrition tracking uses foods you explicitly log. The Nutrition Coach can explain selected FoodLens records locally. Optional account sync is available when Supabase is configured.')] },
    { path: '/mission', title: 'Our mission', intro: 'Make packaged-food labels easier to understand and compare.',
      sections: [section('Put the label first', 'Show where readings came from, keep serving sizes visible, and explain gaps or conflicts in plain language. A shopping recommendation should follow the evidence and the goals you choose.'),
        section('Keep safety visible', 'Show printed warnings separately from nutrition scores. Keep household preferences in the browser.', [['Health disclaimer', '/health-disclaimer'], ['Privacy policy', '/privacy']])] },
    { path: '/team', title: 'Our team', intro: 'FoodLens 360 is an independent development project.',
      sections: [section('Project contributors', 'The project repository records contribution history. This preview has no published staff directory or formal organisational profile.', [['Project on GitHub', project]])] },
    { path: '/careers', title: 'Careers', intro: 'There are no published FoodLens 360 job openings.',
      sections: [section('Follow development', 'Visit the project repository for technical updates. This preview does not collect applications or résumés.', [['Project on GitHub', project]])] },
  ] },
  { title: 'For businesses', pages: [
    { path: '/partnerships', title: 'Partner with us', intro: 'FoodLens 360 is exploring how better label evidence could help shoppers.',
      sections: [section('Partnership status', 'The development preview does not have a published partner programme, commercial integration or partnership intake.'),
        section('Potential areas', 'Future work may explore access to better product label data and practical ways to verify it.', [['Food brands', '/food-brands'], ['Research collaboration', '/research']])] },
    { path: '/food-brands', title: 'Food brands', intro: 'FoodLens 360 reads evidence from the package a shopper submits.',
      sections: [section('Product information', 'There is no brand portal or listing submission tool. The scanner keeps evidence tied to the scanned label and does not treat marketing claims as verified nutrition information.'),
        section('Label corrections', 'Users can correct a readable quantity for their own current scan. This does not publish a catalog change.', [['Feedback', '/feedback']])] },
    { path: '/research', title: 'Research collaboration', intro: 'Label readability, evidence quality and accessible comparisons are areas for future study.',
      sections: [section('Current status', 'There is no open study, participant recruitment or formal research intake. The project does not collect participant health profiles.'),
        section('Methods', 'The repository describes the score, label processing and open questions for future validation.', [['Project on GitHub', project]])] },
  ] },
  { title: 'Let us help you', pages: [
    { path: '/contact', title: 'Contact us', intro: 'There is no verified public FoodLens 360 support email or phone line.',
      sections: [section('Project information', 'The project repository is the current reference for development updates. It is not an emergency or individual health advice channel.', [['Project on GitHub', project], ['Help and support', '/help']])] },
    { path: '/help', title: 'Help and support', intro: 'Troubleshoot scans, understand the results, and manage your local profile.',
      sections: [section('Get a readable scan', 'Use sharp photos of one product. Include the full nutrition table, its column headings, and the ingredients. If your camera is unavailable, upload a photo.', [['Open Food Scanner', '/scanner']]),
        section('Understand the result', 'Read the amounts on the basis shown and open label evidence to review the original text. Check warnings separately and use manual corrections only for values visible on the label.', [['FAQs', '/faq'], ['Health disclaimer', '/health-disclaimer']]),
        section('Manage profiles', 'Create, edit or remove profiles in this browser. Switching profiles updates the personal result without uploading your preferences.', [['Manage profiles', '/profile']])] },
    { path: '/faq', title: 'FAQs', intro: 'Common questions about packaged-food scans and the development preview.', faq: true,
      sections: [section('Can I use FoodLens to check an allergy?', 'FoodLens highlights matching words and possible cross-contact. Always check the original package. A missing or unclear declaration cannot establish suitability.'),
        section('Why does a score say provisional?', 'Some amounts may be missing, printed as limits or corrected by you. The score uses comparable values and shows how much of the needed information was available.'),
        section('What happens to my photos and profile?', 'You choose when to send package photos for analysis. Your profile, allergies and profile photo remain in your browser.', [['Privacy policy', '/privacy']]),
        section('Are the other tools ready?', 'Packaged scans, comparisons, grocery baskets and local profiles are implemented. Nutrition tracking uses recorded portions. The Nutrition Coach explains selected records and can optionally use Gemini to interpret typed questions. More languages are planned.')] },
    { path: '/feedback', title: 'Feedback', intro: 'Useful feedback explains what you expected and what the preview showed.',
      sections: [section('What to include', 'Note the app page, the relevant printed heading or ingredient, and what was difficult to use. Remove personal health information and identifiers from any example.'),
        section('Where to find the project', 'There is no in-app feedback submission or support inbox. The repository has the current development information.', [['Project on GitHub', project]])] },
  ] },
  { title: 'Learn more', pages: [
    { path: '/privacy', title: 'Privacy policy', intro: 'How the FoodLens 360 development preview handles information.', review: true,
      sections: [section('What stays in this browser', 'Household profiles, photos, goals, allergies, grocery baskets, entered purchase prices and appearance preferences are stored locally. Delete a profile in User Profile or clear site data to remove local settings. Scan corrections exist only for the current scan session.'),
        section('Optional cloud copies', 'Signing in opens a separate workspace. Before enabling sync, choose the information to send to Supabase. This can include household names, dietary notes, allergies, label readings, prices and baskets. Raw package photos and profile pictures stay out of cloud sync. Use Account Settings to export data, remove cloud copies or submit an account deletion request.', [['Account Settings', '/account']]),
        section('Nutrition diary', 'Only foods you explicitly record count toward your nutrition totals. Dates, portions, diary notes and targets stay in this browser unless you separately choose nutrition sync in Account Settings. Scanning and catalogue requests do not include the diary.'),
        section('Nutrition Coach', 'The coach answers supported questions locally by default. If you enable Gemini interpretation, your typed question and available topic names go to Google. Keep personal details out of questions you send. Attached records, photos, private preferences and prior messages are excluded. Optional conversation history stays in the current browser workspace, with controls to remove saved chats.', [['Open the Nutrition Coach', '/coach']]),
        section('Offline copies and scan drafts', 'FoodLens caches public application files for offline use. Choose Save draft to keep raw photos in this browser. Reconnecting does not send photos. Choose Analyze Product to submit selected images. Successful analysis of a saved draft replaces its stored photos with structured readings. Drafts can be removed in the scanner. Browser storage can be cleared or evicted; these records are not a guaranteed backup.'),
        section('What a scan sends', 'When you choose Analyze Product, the app re-encodes your photos and removes original filenames and image metadata. The Worker sends package images to Google Gemini. A separate optional request can send short label-based points to rank the summary. Personal profiles and preferences are excluded.'),
        section('Alternative lookups', 'If you choose Find alternatives, the Worker sends a product barcode or category to Open Food Facts. It briefly caches catalogue results. Your profile and photos are excluded from lookup. Catalogue comparison records are stored in this browser. Loading a catalogue image contacts the Open Food Facts image host.'),
        section('Provider processing', 'The FoodLens Worker does not store submitted photos. Google handles submissions under its own terms and may use free-tier submissions to improve its products. Keep personal details out of the photo itself.', [['Google Gemini API terms', 'https://ai.google.dev/gemini-api/terms']])] },
    { path: '/terms', title: 'Terms of service', intro: 'Draft terms for using the FoodLens 360 development preview.', review: true,
      sections: [section('Use of the preview', 'Scan packaged food labels you can share. Example tools use demonstration data, and features may change as development continues.'),
        section('Using scan results', 'Verify label readings, ingredients and warnings on the package. FoodLens results support shopping comparisons. They cannot determine whether a food is safe for an allergy or replace professional advice.', [['Nutrition and health disclaimer', '/health-disclaimer']]),
        section('External services', 'Scanning and optional coach question interpretation use Google Gemini. Opt-in alternative lookup uses Open Food Facts. External links and provider services are subject to their own terms.', [['Privacy policy', '/privacy']])] },
    { path: '/health-disclaimer', title: 'Nutrition and health disclaimer', intro: 'FoodLens helps you interpret packaged-food labels and compare nutrition.', review: true,
      sections: [section('Check the original package', 'Scans can miss or misread label information. Check the original ingredients, allergens, warnings and serving measurements. A missing warning does not establish that a food is safe for an allergy.'),
        section('Use the information for general guidance', 'A Match Score or summary describes label evidence and selected shopping goals. It cannot diagnose a condition, replace professional advice or establish a person’s exposure to an additive.')] },
    { path: '/security', title: 'Security', intro: 'How the development preview limits what is sent and processed.',
      sections: [section('Local handling', 'Profiles and preferences stay in browser storage. Scan submissions do not include profiles. The app removes original image metadata before upload.'),
        section('Cloud access', 'Supabase Auth verifies account sessions. Database row policies isolate account records, and authenticated operations check the current account before changing data. Guest features work without a Supabase account.'),
        section('Offline storage', 'The service worker caches public application assets only. Authentication, Gemini, and cloud data responses are outside that cache. The browser keeps drafts under the current workspace. Browser storage is accessible to anyone with access to this browser profile and has no FoodLens-managed encryption.'),
        section('Worker controls', 'The Worker checks request origin, size, expected upload fields and file signatures. It keeps the Gemini credential server-side and validates the model output before showing it. This preview is configured for local development.'),
        section('Coach limits', 'The coach Worker accepts bounded questions and returns a validated topic and display choice. It has no access to browser records or application actions. The browser selects and reads only attached records. Coach requests and provider responses are excluded from application logs.'),
        section('Reporting a concern', 'There is no verified dedicated security contact. The project repository describes current implementation and status. Keep sensitive details out of public reports.', [['Project on GitHub', project]])] },
  ] },
  { title: 'Connect with us', pages: [
    social('/instagram','Instagram','instagram'), social('/facebook','Facebook','facebook'), social('/linkedin','LinkedIn','linkedin'),
    social('/x','X / Twitter','twitter-x'), social('/youtube','YouTube','youtube'),
  ] },
];




export const androidPage: InformationPage = {
  path: '/android',
  title: 'Android app',
  intro: 'FoodLens 360 is currently a web development preview.',
  sections: [section('Google Play availability', 'An Android app and a Google Play listing are planned. There is no published listing or download at this time.',
    [['Return to the web preview', '/']])],
};

export const informationPages = [...informationGroups.flatMap(({ pages }) => pages), androidPage];
