export const CONSULT_FEE = "KSh 500";

export default function ConsultationFee({ compact = false }: { compact?: boolean }) {
  if (compact) return <p className="fee-note"><b>Consultation fee: {CONSULT_FEE}</b>, fixed and payable before the consultation begins.</p>;
  return (
    <div className="fee-box" role="note">
      <h3>Account Recovery: Consultation Fee Policy</h3>
      <p>For services involving hacked, deleted, inaccessible or compromised email and online accounts, a mandatory consultation fee of <b>{CONSULT_FEE}</b> applies.</p>
      <p>This fee is fixed and non-negotiable. It covers the initial consultation, assessment and understanding of your specific issue, so we can determine the appropriate recovery approach and the support required.</p>
      <p>Our service fees for other services are negotiable, but the {CONSULT_FEE} consultation fee for account recovery is compulsory and must be paid <b>before the consultation process begins</b>.</p>
      <p>Our goal is to understand your situation clearly and provide the most appropriate assistance towards recovering your account. The fee covers the consultation only. It does not guarantee that an account can be recovered, and any official platform fees are separate.</p>
    </div>
  );
}
