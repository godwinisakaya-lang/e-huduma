// Logo files are the originals supplied by the owner. Never recolour, crop or stretch them.
export interface LogoRef { src: string; alt: string; }

export const COAT_OF_ARMS: LogoRef = { src: "/logos/coat-of-arms.jpg", alt: "Republic of Kenya coat of arms" };

const LOGOS: Record<string, LogoRef> = {
  kra: { src: "/logos/kra.jpg", alt: "Kenya Revenue Authority logo" },
  ecitizen: { src: "/logos/ecitizen.jpg", alt: "eCitizen Kenya logo" },
  helb: { src: "/logos/helb.jpg", alt: "Higher Education Loans Board logo" },
  ntsa: { src: "/logos/ntsa.jpg", alt: "National Transport and Safety Authority logo" },
  sha: { src: "/logos/sha.jpg", alt: "Social Health Authority logo" },
};

// Categories without a supplied agency logo use the Republic of Kenya coat of arms.
export const logoFor = (categoryId: string): LogoRef => LOGOS[categoryId] ?? COAT_OF_ARMS;
export const AGENCY_IDS = ["kra", "ecitizen", "helb", "ntsa", "sha"] as const;
export const AGENCY_NAMES: Record<string, string> = { kra: "Kenya Revenue Authority", ecitizen: "eCitizen Kenya", helb: "Higher Education Loans Board", ntsa: "National Transport and Safety Authority", sha: "Social Health Authority" };
