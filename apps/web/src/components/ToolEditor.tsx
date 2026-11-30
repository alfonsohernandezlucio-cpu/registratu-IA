import { useState, type FormEvent } from 'react';
import { AI_TOOLS, FREQUENCIES, INFO_TYPES, INFO_TYPE_RISK, OTHER_TOOL, flattenIssues, toolSchema, type ToolInput } from '@sumimsa/shared';
import { Icon } from './Icon';

const INFO_HELP: Record<string, string> = {
  Pública: 'Información disponible al público en general.',
  Interna: 'Información de uso interno, sin carácter sensible.',
  Confidencial: 'Información estratégica, financiera, contractual o de clientes.',
  'Datos personales': 'Datos que identifican a una persona (nombres, RFC, CURP, teléfonos, etc.).',
};

export const emptyTool = (): ToolInput => ({
  toolName: '',
  provider: '',
  usageDescription: '',
  applicationArea: '',
  frequency: '' as ToolInput['frequency'],
  infoType: '' as ToolInput['infoType'],
});

export function ToolEditor({
  initial,
  existingNames,
  onSave,
  onCancel,
}: {
  initial: ToolInput;
  existingNames: string[];
  onSave: (t: ToolInput) => void;
  onCancel: () => void;
}) {
  const isCatalog = (n: string) => AI_TOOLS.some((t) => t.name === n);
  const [choice, setChoice] = useState<string>(initial.toolName ? (isCatalog(initial.toolName) ? initial.toolName : OTHER_TOOL) : '');
  const [t, setT] = useState<ToolInput>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const pick = (name: string) => {
    setChoice(name);
    const cat = AI_TOOLS.find((x) => x.name === name);
    setT((p) => ({ ...p, toolName: cat ? cat.name : isCatalog(p.toolName) ? '' : p.toolName, provider: cat ? cat.provider : isCatalog(p.toolName) ? '' : p.provider }));
    setErrors({});
  };

  const set = <K extends keyof ToolInput>(k: K, v: ToolInput[K]) => {
    setT((p) => ({ ...p, [k]: v }));
    setErrors((e) => ({ ...e, [k]: '' }));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const r = toolSchema.safeParse(t);
    const errs = r.success ? {} : flattenIssues(r.error);
    if (!choice) errs.toolName = 'Seleccione una herramienta.';
    if (r.success && existingNames.includes(r.data.toolName.toLowerCase())) errs.toolName = 'Esta herramienta ya está registrada. Edítela en la lista.';
    setErrors(errs);
    if (Object.keys(errs).length === 0 && r.success) onSave(r.data);
  };

  const risky = t.infoType && INFO_TYPE_RISK[t.infoType] === 'alto';
  const err = (k: string) =>
    errors[k] ? (
      <span className="field-error" role="alert">
        {errors[k]}
      </span>
    ) : null;

  return (
    <form className="card tool-editor" onSubmit={submit} noValidate aria-label="Datos de la herramienta">
      <h3>{initial.toolName ? 'Editar herramienta' : 'Agregar herramienta de IA'}</h3>

      <fieldset className="field">
        <legend className="field-label">Herramienta *</legend>
        <div className="chips" role="radiogroup">
          {[...AI_TOOLS.map((x) => x.name), OTHER_TOOL].map((name) => (
            <button
              type="button"
              key={name}
              role="radio"
              aria-checked={choice === name}
              className={`chip ${choice === name ? 'is-selected' : ''}`}
              onClick={() => pick(name)}
            >
              {choice === name && <Icon name="check" size={14} />} {name === OTHER_TOOL ? 'Otra herramienta' : name}
            </button>
          ))}
        </div>
        {err('toolName')}
      </fieldset>

      <div className="grid-2">
        {choice === OTHER_TOOL && (
          <label className="field">
            <span className="field-label">Nombre de la herramienta *</span>
            <input value={t.toolName} maxLength={80} onChange={(e) => set('toolName', e.target.value)} aria-invalid={!!errors.toolName} placeholder="Ej. Midjourney, NotebookLM…" />
          </label>
        )}
        <label className="field">
          <span className="field-label">Proveedor *</span>
          <input value={t.provider} maxLength={80} onChange={(e) => set('provider', e.target.value)} aria-invalid={!!errors.provider} readOnly={choice !== OTHER_TOOL && !!choice} />
          {err('provider')}
        </label>
        <label className="field">
          <span className="field-label">Área de aplicación *</span>
          <input value={t.applicationArea} maxLength={120} onChange={(e) => set('applicationArea', e.target.value)} aria-invalid={!!errors.applicationArea} placeholder="Ej. Reportes financieros, atención a clientes" />
          {err('applicationArea')}
        </label>
        <label className="field">
          <span className="field-label">Frecuencia de utilización *</span>
          <select value={t.frequency} onChange={(e) => set('frequency', e.target.value as ToolInput['frequency'])} aria-invalid={!!errors.frequency}>
            <option value="">Seleccione…</option>
            {FREQUENCIES.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
          {err('frequency')}
        </label>
      </div>

      <label className="field">
        <span className="field-label">Descripción de su uso laboral *</span>
        <textarea
          rows={3}
          maxLength={1000}
          value={t.usageDescription}
          onChange={(e) => set('usageDescription', e.target.value)}
          aria-invalid={!!errors.usageDescription}
          placeholder="Describa para qué utiliza la herramienta en su trabajo (mínimo 10 caracteres)."
        />
        <span className="field-help">{t.usageDescription.length}/1000</span>
        {err('usageDescription')}
      </label>

      <fieldset className="field">
        <legend className="field-label">Tipo de información que utiliza *</legend>
        <div className="radio-cards">
          {INFO_TYPES.map((i) => (
            <label key={i} className={`radio-card risk-${INFO_TYPE_RISK[i]} ${t.infoType === i ? 'is-selected' : ''}`}>
              <input type="radio" name="infoType" value={i} checked={t.infoType === i} onChange={() => set('infoType', i)} />
              <strong>{i}</strong>
              <small>{INFO_HELP[i]}</small>
            </label>
          ))}
        </div>
        {err('infoType')}
      </fieldset>

      {risky && (
        <div className="alert alert-warn" role="status">
          <Icon name="warn" /> Usted indica que utiliza información <strong>{t.infoType.toLowerCase()}</strong>. Verifique que la herramienta esté
          autorizada por SUMIMSA para ese tipo de información y evite ingresar datos que no sean estrictamente necesarios.
        </div>
      )}

      <div className="actions">
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" className="btn btn-primary">
          <Icon name="check" /> Guardar herramienta
        </button>
      </div>
    </form>
  );
}
