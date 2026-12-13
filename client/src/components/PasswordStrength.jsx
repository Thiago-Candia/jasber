import { STRENGTH_LABELS, evaluatePassword } from "../utils/passwordStrength";

const PasswordStrength = ({ id, password }) => {
  const { requirements, level } = evaluatePassword(password);

  return (
    <div id={id} className="password-strength">
      <p className="password-strength__level" role="status">
        {level ? (
          <>
            Seguridad: <strong className={`password-strength__name password-strength__name--${level}`}>{STRENGTH_LABELS[level]}</strong>
          </>
        ) : (
          "Escribí una contraseña para ver qué tan segura es."
        )}
      </p>
      <div className="password-strength__bar" aria-hidden="true">
        <span className={`password-strength__fill password-strength__fill--${level ?? "none"}`} />
      </div>
      <ul className="password-strength__list">
        {requirements.map((item) => (
          <li
            key={item.id}
            className={`password-strength__item${item.met ? " password-strength__item--met" : ""}`}
          >
            <span aria-hidden="true">{item.met ? "✓" : "✗"}</span>
            <span>
              {item.label}
              {item.required ? " (obligatorio)" : ""}
              <span className="visually-hidden">{item.met ? ": cumplido" : ": pendiente"}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default PasswordStrength;
