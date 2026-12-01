export const COUNTRIES = ["Australia","Austria","Bahrain","Belgium","Canada","China","Denmark","Egypt","Ethiopia","Finland","France","Germany","Ghana","India","Ireland","Italy","Japan","Kuwait","Malaysia","Netherlands","New Zealand","Nigeria","Norway","Oman","Poland","Qatar","Rwanda","Saudi Arabia","Singapore","South Africa","South Korea","South Sudan","Spain","Sweden","Switzerland","Tanzania","Turkey","Uganda","United Arab Emirates","United Kingdom","United States","Zambia","Zimbabwe","Other country"];
// Country calling codes (without +). Kenya first.
export const DIAL: [string, string][] = [["254","Kenya +254"],["1","US/Canada +1"],["44","UK +44"],["971","UAE +971"],["255","Tanzania +255"],["256","Uganda +256"],["250","Rwanda +250"],["27","South Africa +27"],["61","Australia +61"],["49","Germany +49"],["33","France +33"],["39","Italy +39"],["31","Netherlands +31"],["46","Sweden +46"],["47","Norway +47"],["91","India +91"],["86","China +86"],["81","Japan +81"],["966","Saudi Arabia +966"],["974","Qatar +974"],["968","Oman +968"],["965","Kuwait +965"],["973","Bahrain +973"],["353","Ireland +353"],["64","New Zealand +64"],["41","Switzerland +41"],["234","Nigeria +234"],["233","Ghana +233"],["20","Egypt +20"],["90","Turkey +90"]];
// Official immigration links. Only well-known government sites are listed; verify on arrival, links can change.
export const VISA_LINKS: Record<string, string> = {
  "United Kingdom": "https://www.gov.uk/browse/visas-immigration",
  "United States": "https://travel.state.gov/content/travel/en/us-visas.html",
  "Canada": "https://www.canada.ca/en/immigration-refugees-citizenship.html",
  "Australia": "https://immi.homeaffairs.gov.au",
  "United Arab Emirates": "https://icp.gov.ae",
  "South Africa": "https://www.dha.gov.za",
  "India": "https://indianvisaonline.gov.in",
};
export const MFA_URL = "https://mfa.go.ke";
export const ETA_URL = "https://www.etakenya.go.ke";
// Official recovery pages and help centres per platform.
export const PLATFORMS: [string, string][] = [
  ["Gmail / Google", "https://accounts.google.com/signin/recovery"],
  ["Outlook / Hotmail / Microsoft", "https://account.live.com/acsr"],
  ["Yahoo Mail", "https://help.yahoo.com"],
  ["iCloud / Apple", "https://iforgot.apple.com"],
  ["Facebook", "https://www.facebook.com/hacked"],
  ["Instagram", "https://help.instagram.com"],
  ["TikTok", "https://support.tiktok.com"],
  ["X (Twitter)", "https://help.x.com"],
  ["WhatsApp", "https://faq.whatsapp.com"],
  ["Other platform", ""],
];
