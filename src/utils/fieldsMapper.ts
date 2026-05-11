// utils/fieldsMapper.ts
export const getFieldComponent = (field: any): string => {
  // Type de champ basé sur uitype
  if (field.uitype === 1) return 'text'      // Text
  if (field.uitype === 2) return 'number'    // Number
  if (field.uitype === 5) return 'date'      // Date
  if (field.uitype === 7) return 'number'    // Currency
  if (field.uitype === 10) return 'reference' // Reference
  if (field.uitype === 15) return 'picklist'  // Picklist
  if (field.uitype === 16) return 'picklist'  // Combo
  if (field.uitype === 56) return 'boolean'   // Checkbox
  if (field.uitype === 53) return 'owner'     // Assigned To
  if (field.uitype === 69) return 'image'     // Image
  if (field.uitype === 71) return 'currency'  // Currency
  if (field.uitype === 72) return 'number'    // Percent
  if (field.uitype === 85) return 'email'     // Email
  if (field.uitype === 86) return 'phone'     // Phone
  if (field.uitype === 99) return 'password'  // Password
  if (field.uitype === 101) return 'textarea' // TextArea
  
 
  if (field.type === 'string') return 'text'
  if (field.type === 'integer' || field.type === 'double') return 'number'
  if (field.type === 'boolean') return 'boolean'
  if (field.type === 'date') return 'date'
  if (field.type === 'reference') return 'reference'
  
  return 'text'
}