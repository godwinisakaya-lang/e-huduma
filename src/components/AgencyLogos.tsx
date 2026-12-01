import { Link } from "react-router-dom";
import { AGENCY_IDS, AGENCY_NAMES, logoFor } from "../lib/agencies";

export default function AgencyLogos() {
  return (
    <section className="block" style={{ paddingTop: 0 }}><div className="wrap">
      <h2>Government Services We Help You Access</h2>
      <div className="logo-grid">
        {AGENCY_IDS.map((id) => (
          <Link key={id} to={`/services?c=${id}`} className="logo-tile" aria-label={`${AGENCY_NAMES[id]} services`}>
            <img src={logoFor(id).src} alt={logoFor(id).alt} loading="lazy" />
          </Link>
        ))}
      </div>
      <p className="logo-disclaimer">
        EHUDUMA is an independent digital assistance provider. Government agency logos are displayed solely to identify the institutions whose services customers may need assistance accessing. We are not affiliated with or endorsed by these institutions.
      </p>
    </div></section>
  );
}
