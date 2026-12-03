const LABELS = {
  online: "En línea",
  away: "Ausente",
  offline: "Desconectado"
};

const PresenceDot = ({ status, decorative = false }) => {
  if (!LABELS[status]) return null;

  return (
    <span
      className={`presence presence--${status}`}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : LABELS[status]}
      aria-hidden={decorative || undefined}
    />
  );
};

export default PresenceDot;
