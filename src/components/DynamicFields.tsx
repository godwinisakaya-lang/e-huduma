import { COUNTRIES } from "../data/countries";
import { COUNTIES } from "../lib/contact";
import type { FormField } from "../lib/types";
import { tr } from "../lib/i18n";

/** Renders the admin-configured questions for a service or category (the service form engine). */
export default function DynamicFields({ fields, values, onChange, errors }: {
  fields: FormField[]; values: Record<string, unknown>; onChange: (key: string, v: unknown) => void; errors: Record<string, string>;
}) {
  if (!fields.length) return null;
  return (
    <div className="row">
      {fields.map((f) => {
        const id = `ff-${f.key}`;
        const v = values[f.key];
        const common = { id, required: f.required, "aria-invalid": Boolean(errors[f.key]) || undefined };
        let input;
        switch (f.field_type) {
          case "textarea":
            input = <textarea {...common} rows={3} maxLength={f.max_length} placeholder={f.placeholder ?? ""} value={String(v ?? "")} onChange={(e) => onChange(f.key, e.target.value)} />; break;
          case "select": case "country": case "county": {
            const opts = f.field_type === "country" ? COUNTRIES : f.field_type === "county" ? COUNTIES : f.options;
            input = <select {...common} value={String(v ?? "")} onChange={(e) => onChange(f.key, e.target.value)}><option value="">{tr("Select…")}</option>{opts.map((o) => <option key={o} value={o}>{f.field_type === "select" ? tr(o) : o}</option>)}</select>; break;
          }
          case "checkbox":
            input = <input {...common} type="checkbox" style={{ width: "auto" }} checked={Boolean(v)} onChange={(e) => onChange(f.key, e.target.checked)} />; break;
          default:
            input = <input {...common} type={f.field_type === "phone" ? "tel" : f.field_type} maxLength={f.max_length} placeholder={f.placeholder ?? ""}
                      value={String(v ?? "")} onChange={(e) => onChange(f.key, e.target.value)} />;
        }
        return (
          <div key={f.id} style={f.field_type === "textarea" ? { gridColumn: "1 / -1" } : undefined}>
            <label htmlFor={id}>{tr(f.label)}{f.required ? "" : ` (${tr("optional")})`}</label>
            {input}
            {f.help_text && <div className="muted">{tr(f.help_text)}</div>}
            {errors[f.key] && <div className="err" role="alert">{errors[f.key]}</div>}
          </div>
        );
      })}
    </div>
  );
}

export function validateFields(fields: FormField[], values: Record<string, unknown>): Record<string, string> {
  const e: Record<string, string> = {};
  for (const f of fields) {
    const v = values[f.key];
    const empty = v === undefined || v === null || (typeof v === "string" && !v.trim()) || v === false;
    if (f.required && empty) e[f.key] = tr("{label} is required.", { label: tr(f.label) });
    else if (typeof v === "string" && v.length > f.max_length) e[f.key] = tr("Keep this under {n} characters.", { n: f.max_length });
  }
  return e;
}
