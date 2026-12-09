import { useEffect, useRef } from "react";
import "./WorkspaceDialog.css";

export default function WorkspaceDialog({ open, title, eyebrow, description, fields = [], initialValues = {}, submitLabel = "Save", destructive = false, busy = false, error = "", onCancel, onSubmit }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
    return undefined;
  }, [open]);

  const submit = (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    onSubmit(values);
  };

  return <dialog ref={dialogRef} className="workspace-dialog" aria-labelledby="workspace-dialog-title" onCancel={(event) => { event.preventDefault(); onCancel(); }}>
    <form className="workspace-dialog__form" onSubmit={submit}>
      <header className="workspace-dialog__head"><div><span>{eyebrow || "PROJECT HUB · FIELDNOTES"}</span><h2 id="workspace-dialog-title">{title}</h2>{description && <p>{description}</p>}</div><button type="button" className="workspace-dialog__close" onClick={onCancel} aria-label="Close dialog">×</button></header>
      {!!fields.length && <div className="workspace-dialog__fields">{fields.map((field) => <label className={field.type === "textarea" ? "workspace-dialog__field workspace-dialog__field--wide" : "workspace-dialog__field"} key={field.name}>
        <span>{field.label}{field.required === false && <small> · optional</small>}</span>
        {field.type === "textarea" ? <textarea autoFocus={fields[0] === field} name={field.name} required={field.required !== false} maxLength={field.maxLength} rows={field.rows || 4} placeholder={field.placeholder} defaultValue={initialValues[field.name] || ""} />
          : field.type === "select" ? <select autoFocus={fields[0] === field} name={field.name} required={field.required !== false} defaultValue={initialValues[field.name] || ""}><option value="" disabled>{field.placeholder || "Choose an option"}</option>{field.options.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select>
            : <input autoFocus={fields[0] === field} name={field.name} type={field.type || "text"} required={field.required !== false} min={field.min} max={field.max} step={field.step} maxLength={field.maxLength} placeholder={field.placeholder} defaultValue={initialValues[field.name] ?? ""} />}
      </label>)}</div>}
      {error && <p className="workspace-dialog__error" role="alert">{error}</p>}
      <footer className="workspace-dialog__actions"><button type="button" className="workspace-dialog__cancel" onClick={onCancel} disabled={busy}>Cancel</button><button type="submit" className={destructive ? "workspace-dialog__submit workspace-dialog__submit--danger" : "workspace-dialog__submit"} disabled={busy}>{busy ? "Saving…" : submitLabel}</button></footer>
    </form>
  </dialog>;
}
