export function Notice({ tone = "info", title, message }: { tone?: "info" | "success" | "warning" | "danger"; title: string; message?: string }) {
  return (
    <div className={`notice notice-${tone}`}>
      <strong>{title}</strong>
      {message ? <span>{message}</span> : null}
    </div>
  );
}
