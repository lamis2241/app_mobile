// utils/fieldsMapper.ts
// Convertit les métadonnées d'un champ VtigerCRM vers un identifiant de composant.
//
// IMPORTANT: L'API VtigerCRM WebservicePremium retourne:
//   - field.uitype : string OU number selon la version ("26" ou 26)
//   - field.type   : string OU objet { name: "time" } selon le champ
// On normalise les deux avant toute comparaison.

export const getFieldComponent = (field: any): string => {
  // Normalise uitype → toujours un entier (NaN si absent)
  const uitype = field.uitype != null ? parseInt(String(field.uitype), 10) : NaN;

  // Normalise type → toujours une string lowercase
  const rawType = field.type;
  const typeName =
    typeof rawType === "object" && rawType !== null
      ? String(rawType?.name || "").toLowerCase()   // { name: "time" } → "time"
      : typeof rawType === "string"
        ? rawType.toLowerCase()                      // "time" → "time"
        : "";

  // ── Mapping prioritaire par uitype ────────────────────────────────────────
  if (!isNaN(uitype)) {
    switch (uitype) {
      case 1:   return "text";
      case 2:   return "text";       // VARCHAR — pas un number
      case 3:   return "text";
      case 4:   return typeName === "recordnumber" ? "text" : "number";
      case 5:   return "date";
      case 6:   return "datetime";
      case 7:   return (typeName === "integer" || typeName === "float" || typeName === "double" || typeName === "decimal") ? "number" : "currency";
      case 8:   return "textarea";
      case 9:   return "picklist";
      case 10:  return "reference";
      case 11:  return "phone";
      case 13:  return "email";
      case 14:  return "text";
      case 15:  return "picklist";
      case 16:  return "picklist";
      case 17:  return "textarea";
      case 19:  return "textarea";
      case 20:  return "picklist";
      case 21:  return "text";
      case 22:  return "textarea";
      case 24:  return "text";
      case 25:  return "boolean";
      case 26:  return "time";        // Heure HH:MM — uitype officiel VtigerCRM
      case 27:  return "textarea";
      case 28:  return "text";
      case 33:  return "multipicklist";
      case 34:  return "multipicklist";
      case 37:  return "number";
      case 51:  return "reference";
      case 52:  return "reference";
      case 53:  return "owner";
      case 55:  return "datetime";
      case 56:  return "boolean";
      case 67:  return "phone";
      case 68:  return "url";
      case 69:  return "image";
      case 71:  return (typeName === "integer" || typeName === "float" || typeName === "double" || typeName === "decimal") ? "number" : "currency";
      case 311: return "image";      // multiImage
      case 72:  return "number";
      case 80:  return "number";
      case 81:  return "number";
      case 82:  return "reference";
      case 83:  return "reference";
      case 84:  return "reference";
      case 85:  return "email";
      case 86:  return "phone";
      case 99:  return "password";
      case 101: return "textarea";
      case 117: return "reference";
    }
  }

  // ── Fallback par type string (normalisé) ──────────────────────────────────
  switch (typeName) {
    case "string":
    case "text":
    case "varchar":      return "text";
    case "integer":
    case "float":
    case "double":
    case "decimal":
    case "percent":      return "number";
    case "currency":     return "currency";
    case "boolean":
    case "checkbox":     return "boolean";
    case "date":         return "date";
    case "time":         return "time";
    case "datetime":     return "datetime";
    case "phone":        return "phone";
    case "email":        return "email";
    case "url":          return "url";
    case "textarea":
    case "richtext":     return "textarea";
    case "image":
    case "multiimage":   return "image";
    case "recordnumber": return "text";
    case "percentage":   return "picklist";
    case "reference":
    case "relate":       return "reference";
    case "owner":
    case "sharedowner":  return "owner";
    case "picklist":     return "picklist";
    case "multipicklist": return "multipicklist";
  }

  return "text";
};

// Helper utilisé dans les screens pour comparer uitype sans se soucier du type string/number
export const uitypeIs = (field: any, ...values: number[]): boolean => {
  const u = parseInt(String(field?.uitype), 10);
  return values.includes(u);
};
