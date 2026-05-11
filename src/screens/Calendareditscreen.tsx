// src/screens/CalendarEditScreen.tsx
import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
  Modal,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import DateTimePicker from "@react-native-community/datetimepicker";

import {
  getCalendarFields,
  getRecordCalendar,   // ← ajouter si manquant
  updateCalendarRecord,
  searchReference,
} from "../services/calendarApi";
import { getModuleFields, createRecord, getModuleLabelFr } from "../services/moduleApi";
import { getUsersList } from "../services/userApi";
import { getFieldComponent } from "../utils/fieldsMapper";
import { useModuleLabel } from "../hooks/useModuleLabel";

type Props = { navigation: any; route: any };

/* ─────────────────────────────────────────────
   HELPERS (identiques à CalendarAddScreen)
───────────────────────────────────────────── */

function normalizeName(name: string): string {
  return (name || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\s-]/g, "_");
}

function getRefModules(field: any): string[] {
  if (Array.isArray(field.refersTo) && field.refersTo.length > 0) {
    const filtered = field.refersTo.filter((m: string) => m !== "Users");
    if (filtered.length > 0) return filtered;
  }
  if (typeof field.refersTo === "string" && field.refersTo !== "Users") {
    return [field.refersTo];
  }

  const CALENDAR_FIELD_MAP: Record<string, string[]> = {
    link:          ["Accounts", "Leads", "Vendors", "OSSEmployees"],
    process:       ["Project", "Potentials", "ServiceContracts"],
    subprocess:    ["ProjectMilestone", "HelpDesk", "SQuotes"],
    followup:      ["Calendar"],
    linkextend:    ["Contacts"],
    subprocess_sl: ["ProjectTask"],
    referenceLink:         ["Accounts", "Contacts"],
    referenceProcess:      ["Project", "Potentials", "ServiceContracts"],
    referenceSubProcess:   ["ProjectMilestone", "HelpDesk", "SQuotes"],
    referenceExtend:       ["Contacts"],
    referenceSubProcessSL: ["HelpDesk", "SQuotes", "FInvoice"],
  };

  if (CALENDAR_FIELD_MAP[field.name]) return CALENDAR_FIELD_MAP[field.name];
  if (CALENDAR_FIELD_MAP[field.type]) return CALENDAR_FIELD_MAP[field.type];

  const name  = normalizeName(field.name);
  const label = normalizeName(field.label);

  const STANDARD_MAP: Record<string, string[]> = {
    contact_id:   ["Contacts"],
    contactid:    ["Contacts"],
    account_id:   ["Accounts"],
    accountid:    ["Accounts"],
    parent_id:    ["Accounts", "Contacts"],
    related_to:   ["Accounts", "Contacts", "Leads", "Potentials"],
  };

  if (STANDARD_MAP[name])  return STANDARD_MAP[name];
  if (STANDARD_MAP[label]) return STANDARD_MAP[label];

  return [];
}

const REFERENCE_UITYPES = new Set([
  10, 51, 57, 58, 59, 66, 67, 68, 75, 76, 78, 80, 81, 64, 65,
]);

const REFERENCE_TYPES = new Set([
  "reference", "relate",
  "referenceLink", "referenceProcess", "referenceSubProcess",
  "referenceExtend", "referenceSubProcessSL",
]);

function isReferenceField(field: any): boolean {
  if (field.isReference === true) return true;
  if (REFERENCE_UITYPES.has(Number(field.uitype))) return true;
  if (REFERENCE_TYPES.has(field.type)) return true;
  if (getRefModules(field).length > 0) return true;
  return false;
}

function extractLabel(r: any): string {
  if (!r) return "";
  const invalid = ["No label", "no label", "", null, undefined];
  if (r.vendorname    && !invalid.includes(r.vendorname))    return r.vendorname;
  if (r.accountname   && !invalid.includes(r.accountname))   return r.accountname;
  if (r.productname   && !invalid.includes(r.productname))   return r.productname;
  if (r.potentialname && !invalid.includes(r.potentialname)) return r.potentialname;
  if (r.campaignname  && !invalid.includes(r.campaignname))  return r.campaignname;
  if (r.firstname || r.lastname)
    return `${r.firstname || ""} ${r.lastname || ""}`.trim();
  if (r.subject       && !invalid.includes(r.subject))       return r.subject;
  if (r.title         && !invalid.includes(r.title))         return r.title;
  if (r.name          && !invalid.includes(r.name))          return r.name;
  if (r.recordLabel   && !invalid.includes(r.recordLabel))   return r.recordLabel;
  if (r.label         && !invalid.includes(r.label))         return r.label;
  const skip = new Set(["id","crmid","label","recordLabel","modifiedtime","createdtime"]);
  for (const key of Object.keys(r)) {
    if (skip.has(key)) continue;
    const val = r[key];
    if (typeof val === "string" && val.trim() && !invalid.includes(val)) return val;
  }
  return r.id || "";
}

/* ─────────────────────────────────────────────
   REFERENCE FIELD
───────────────────────────────────────────── */
type ReferenceFieldProps = {
  field: any;
  value: string;
  valueLabel: string;
  onSelect: (id: string, label: string) => void;
  onQuickCreate: (module: string) => void;
  styleVariant?: "main" | "modal";
};

function ReferenceField({
  field, value, valueLabel, onSelect, onQuickCreate, styleVariant = "main",
}: ReferenceFieldProps) {
  const s        = styleVariant === "modal" ? refModalStyles : refStyles;
  const modules  = getRefModules(field);
  const multiMod = modules.length > 1;

  const [isOpen,             setIsOpen]             = useState(false);
  const [selectedModule,     setSelectedModule]     = useState(modules[0] || "");
  const [showModuleDropdown, setShowModuleDropdown] = useState(false);
  const [search,             setSearch]             = useState("");
  const [results,            setResults]            = useState<any[]>([]);
  const [loadingRef,         setLoadingRef]         = useState(false);
  const [loadingMore,        setLoadingMore]        = useState(false);
  const [hasMore,            setHasMore]            = useState(true);
  const offsetRef = useRef(0);
  const LIMIT = 100;

  const moduleLabels: Record<string, string> = Object.fromEntries(
    modules.map((mod) => [mod, getModuleLabelFr(mod)])
  );

  const doSearch = async (text: string, mod?: string) => {
    const target = mod || selectedModule;
    if (!target) return;
    setSearch(text);
    offsetRef.current = 0;
    setResults([]);
    setHasMore(true);
    try {
      setLoadingRef(true);
      const res = await searchReference(target, text.length ? text : "%", 0, LIMIT);
      const fresh = (res.items || []).filter(
        (i: any) => i.label && i.label !== "No label" && i.label !== i.id
      );
      setResults(fresh);
      offsetRef.current = fresh.length;
      setHasMore(res.hasMore !== undefined ? res.hasMore === true : fresh.length === LIMIT);
    } catch (err) {
      console.log("ReferenceField doSearch error", err);
    } finally {
      setLoadingRef(false);
    }
  };

  const loadMore = async () => {
    if (loadingMore || !hasMore) return;
    const cur = offsetRef.current;
    try {
      setLoadingMore(true);
      const res = await searchReference(selectedModule, search.length ? search : "%", cur, LIMIT);
      const fresh = (res.items || []).filter(
        (i: any) => i.label && i.label !== "No label" && i.label !== i.id
      );
      if (!fresh.length) { setHasMore(false); return; }
      setResults((prev) => {
        const ids = new Set(prev.map((r) => r.id));
        return [...prev, ...fresh.filter((r: any) => !ids.has(r.id))];
      });
      offsetRef.current = cur + fresh.length;
      setHasMore(res.hasMore !== undefined ? res.hasMore === true : fresh.length === LIMIT);
    } catch (err) {
      console.log("loadMore error", err);
    } finally {
      setLoadingMore(false);
    }
  };

  const switchModule = (mod: string) => {
    setSelectedModule(mod);
    setShowModuleDropdown(false);
    offsetRef.current = 0;
    doSearch("", mod);
  };

  const openPanel = () => { setIsOpen(true); offsetRef.current = 0; doSearch(""); };

  const closeAll = () => {
    setIsOpen(false); setShowModuleDropdown(false);
    setSearch(""); setResults([]); offsetRef.current = 0; setHasMore(true);
  };

  if (modules.length === 0) {
    return (
      <View style={s.container}>
        <Text style={s.label}>
          {field.label}
          {(field.mandatory || field.required) && <Text style={s.required}> *</Text>}
        </Text>
        <TextInput
          style={styleVariant === "modal" ? qStyles.input : styles.input}
          value={value}
          placeholder={field.label}
          onChangeText={(t) => onSelect(t, t)}
        />
      </View>
    );
  }

  return (
    <View style={s.container}>
      <Text style={s.label}>
        {field.label}
        {(field.mandatory || field.required) && <Text style={s.required}> *</Text>}
      </Text>

      {!isOpen && (
        <TouchableOpacity style={s.mainButton} onPress={openPanel}>
          <Text style={s.mainButtonText} numberOfLines={1}>
            {valueLabel || value || "Sélectionner"}
          </Text>
          <Text style={s.arrow}>▼</Text>
        </TouchableOpacity>
      )}

      {isOpen && (
        <View style={s.panel}>
          <View style={s.refBar}>
            {multiMod && (
              <View style={s.modWrapper}>
                <TouchableOpacity style={s.modBtn} onPress={() => setShowModuleDropdown(!showModuleDropdown)}>
                  <Text style={s.modBtnText}>{moduleLabels[selectedModule] || selectedModule}</Text>
                  <Text style={s.modBtnArrow}>{showModuleDropdown ? " ▲" : " ▼"}</Text>
                </TouchableOpacity>
                {showModuleDropdown && (
                  <View style={s.moduleDropdown}>
                    {modules.map((mod) => (
                      <TouchableOpacity
                        key={mod}
                        style={[s.moduleOption, selectedModule === mod && s.moduleOptionActive]}
                        onPress={() => switchModule(mod)}
                      >
                        <Text style={[s.moduleOptionText, selectedModule === mod && s.moduleOptionTextActive]}>
                          {moduleLabels[mod] || mod}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </View>
            )}
            <TextInput
              style={s.searchInput}
              placeholder="Saisir pour chercher"
              placeholderTextColor="#9CA3AF"
              value={search}
              onChangeText={(t) => doSearch(t)}
              autoFocus
            />
            <View style={s.actions}>
              {search.length > 0 && (
                <TouchableOpacity style={s.iconBtn} onPress={() => doSearch("")}>
                  <Text style={s.iconBtnText}>✕</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={s.iconBtn} onPress={() => doSearch(search)}>
                <Text style={s.iconBtnText}>🔍</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.iconBtn, s.addBtn]}
                onPress={() => { closeAll(); onQuickCreate(selectedModule); }}
              >
                <Text style={s.addBtnText}>+</Text>
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView style={s.results} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
            {loadingRef && <Text style={s.hint}>Chargement...</Text>}
            {!loadingRef && results.length === 0 && <Text style={s.hint}>Aucun résultat</Text>}
            {results.map((item) => (
              <TouchableOpacity
                key={item.id}
                style={s.resultItem}
                onPress={() => { onSelect(item.id, item.label); closeAll(); }}
              >
                <Text style={s.resultText}>{item.label}</Text>
              </TouchableOpacity>
            ))}
            {!loadingRef && hasMore && results.length > 0 && (
              <TouchableOpacity style={s.loadMoreBtn} onPress={loadMore} disabled={loadingMore}>
                {loadingMore
                  ? <ActivityIndicator size="small" color="#0F766E" />
                  : <Text style={s.loadMoreText}>Charger plus...</Text>}
              </TouchableOpacity>
            )}
          </ScrollView>

          <TouchableOpacity style={s.closePanel} onPress={closeAll}>
            <Text style={s.closePanelText}>Fermer</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

/* ─────────────────────────────────────────────
   QUICK CREATE MODAL (identique à CalendarAddScreen)
───────────────────────────────────────────── */
type QuickCreateModalProps = {
  visible: boolean;
  module: string;
  onClose: () => void;
  onCreated: (id: string, label: string) => void;
  navigation: any;
};

function QuickCreateModal({ visible, module, onClose, onCreated, navigation }: QuickCreateModalProps) {
  const [fields,      setFields]      = useState<any[]>([]);
  const [form,        setForm]        = useState<any>({});
  const [users,       setUsers]       = useState<any[]>([]);
  const [loading,     setLoading]     = useState(true);
  const [saving,      setSaving]      = useState(false);
  const [openSelect,  setOpenSelect]  = useState<string | null>(null);
  const [search,      setSearch]      = useState("");
  const [showDate,    setShowDate]    = useState<string | null>(null);
  const moduleLabel = useModuleLabel(module);

  useEffect(() => {
    if (visible && module) { loadFields(); loadUsers(); }
  }, [visible, module]);

  const loadUsers = async () => {
    try { const l = await getUsersList(); setUsers(Array.isArray(l) ? l : []); }
    catch (e) { console.log("QCM users error", e); }
  };

  const loadFields = async () => {
    try {
      setLoading(true); setForm({}); setFields([]);
      const all = await getModuleFields(module);
      if (!all || !Array.isArray(all)) return;
      setFields(all);
      const init: any = {};
      all.forEach((f: any) => {
        init[f.name] = f.defaultValue || "";
        if (f.uitype === 56) init[f.name] = "0";
      });
      setForm(init);
    } catch (e) { console.error("QCM fields error", e); }
    finally { setLoading(false); }
  };

  const handleChange = (field: string, value: any, label?: string) => {
    setForm((prev: any) => ({
      ...prev, [field]: value,
      [`${field}_label`]: label ?? prev[`${field}_label`],
    }));
  };

  const handleSave = async () => {
    const missing = fields.filter((f) => (f.mandatory || f.required) && !form[f.name]).map((f) => f.label);
    if (missing.length) { alert(`Champs obligatoires:\n${missing.join("\n")}`); return; }
    try {
      setSaving(true);
      const data: any = {};
      Object.keys(form).forEach((k) => {
        if (form[k] !== "" && form[k] != null) data[k] = form[k];
      });
      const response = await createRecord(module, data);
      if (response?.status === 0) { alert(response?.error?.message || "Erreur"); return; }
      const record = response?.result ?? response;
      const newId = record?.id?.toString() || record?.record_id?.toString() || record?.crmid?.toString() || "";
      if (!newId) { alert("Erreur ID"); return; }
      onCreated(newId, record?.name || extractLabel(record) || newId);
    } catch (e) { console.log("QCM save error", e); alert("Erreur lors de la création"); }
    finally { setSaving(false); }
  };

  const renderQField = (field: any) => {
    const value = form[field.name] ?? null;
    const type  = getFieldComponent(field);

    const isUserField =
      field.name === "assigned_user_id" ||
      field.name === "smownerid" ||
      field.type === "owner" ||
      field.type === "sharedOwner" ||
      field.uitype === 53 ||
      field.uitype === 52;

    const isRefField = !isUserField && isReferenceField(field);

    if (isUserField) {
      const isOpen   = openSelect === field.name;
      const filtered = users.filter((u) => (u.recordLabel || "").toLowerCase().includes(search.toLowerCase()));
      return (
        <View key={field.name} style={qStyles.fieldContainer}>
          <Text style={qStyles.label}>{field.label}{(field.mandatory || field.required) && <Text style={qStyles.required}> *</Text>}</Text>
          <TouchableOpacity style={qStyles.dropdown} onPress={() => { setOpenSelect(isOpen ? null : field.name); setSearch(""); }}>
            <View style={qStyles.dropdownHeader}>
              <Text style={qStyles.dropdownText}>{users.find((u) => u.id === value)?.recordLabel || "Sélectionner un utilisateur"}</Text>
              <Text style={qStyles.arrow}>{isOpen ? "▲" : "▼"}</Text>
            </View>
          </TouchableOpacity>
          {isOpen && (
            <View style={qStyles.selectBox}>
              <TextInput style={qStyles.searchInput} placeholder="Rechercher..." value={search} onChangeText={setSearch} />
              <ScrollView style={{ maxHeight: 150 }} nestedScrollEnabled>
                {filtered.map((u: any) => (
                  <TouchableOpacity key={u.id} style={qStyles.option} onPress={() => { handleChange(field.name, u.id, u.recordLabel); setOpenSelect(null); }}>
                    <Text>{u.recordLabel}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}
        </View>
      );
    }

    if (isRefField) {
      return (
        <ReferenceField
          key={field.name}
          field={field}
          value={value}
          valueLabel={form[`${field.name}_label`] || ""}
          onSelect={(id, lbl) => handleChange(field.name, id, lbl)}
          onQuickCreate={() => {}}
          styleVariant="modal"
        />
      );
    }

    if (field.picklistvalues) {
      const options = Array.isArray(field.picklistvalues) ? field.picklistvalues : Object.values(field.picklistvalues);
      const isOpen  = openSelect === field.name;
      return (
        <View key={field.name} style={qStyles.fieldContainer}>
          <Text style={qStyles.label}>{field.label}{(field.mandatory || field.required) && <Text style={qStyles.required}> *</Text>}</Text>
          <TouchableOpacity style={qStyles.dropdown} onPress={() => { setOpenSelect(isOpen ? null : field.name); setSearch(""); }}>
            <View style={qStyles.dropdownHeader}>
              <Text style={qStyles.dropdownText}>{value || "Sélectionner une option"}</Text>
              <Text style={qStyles.arrow}>{isOpen ? "▲" : "▼"}</Text>
            </View>
          </TouchableOpacity>
          {isOpen && (
            <View style={qStyles.selectBox}>
              <ScrollView style={{ maxHeight: 150 }} nestedScrollEnabled>
                {(options as any[]).map((opt: any, i: number) => {
                  const lbl = typeof opt === "string" ? opt : opt?.label || opt?.value || "";
                  const val = typeof opt === "string" ? opt : opt?.value || opt?.label || "";
                  return (
                    <TouchableOpacity key={i} style={qStyles.option} onPress={() => { handleChange(field.name, val); setOpenSelect(null); }}>
                      <Text>{lbl}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}
        </View>
      );
    }

    if (type === "date" || field.uitype === 5 || field.uitype === 6 || field.uitype === 23) {
      return (
        <View key={field.name} style={qStyles.fieldContainer}>
          <Text style={qStyles.label}>{field.label}{(field.mandatory || field.required) && <Text style={qStyles.required}> *</Text>}</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <TouchableOpacity style={[qStyles.input, { flex: 1, justifyContent: "center" }]} onPress={() => setShowDate(field.name)}>
              <Text>{value ? new Date(value).toLocaleDateString() : "Choisir une date"}</Text>
            </TouchableOpacity>
            {value ? (
              <TouchableOpacity onPress={() => handleChange(field.name, "")}
                style={{ backgroundColor: "#EF4444", paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8 }}>
                <Text style={{ color: "#fff", fontWeight: "600" }}>✕</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          {showDate === field.name && (
            <DateTimePicker
              value={value ? new Date(value) : new Date()}
              mode="date"
              display={Platform.OS === "ios" ? "default" : "calendar"}
              onChange={(event, selectedDate) => {
                if (event.type === "dismissed") { setShowDate(null); return; }
                setShowDate(null);
                if (!selectedDate) return;
                handleChange(field.name, selectedDate.toISOString().split("T")[0]);
              }}
            />
          )}
        </View>
      );
    }

    if (type === "textarea" || field.uitype === 19 || field.uitype === 20) {
      return (
        <View key={field.name} style={qStyles.fieldContainer}>
          <Text style={qStyles.label}>{field.label}{(field.mandatory || field.required) && <Text style={qStyles.required}> *</Text>}</Text>
          <TextInput style={[qStyles.input, { height: 80, textAlignVertical: "top" }]} value={value} placeholder={field.label} multiline numberOfLines={3} onChangeText={(t) => handleChange(field.name, t)} />
        </View>
      );
    }

    if (field.type === "boolean" || field.uitype === 56) {
      return (
        <View key={field.name} style={qStyles.fieldContainer}>
          <Text style={qStyles.label}>{field.label}{(field.mandatory || field.required) && <Text style={qStyles.required}> *</Text>}</Text>
          <TouchableOpacity style={[qStyles.checkbox, value === "1" && { backgroundColor: "#0F766E" }]} onPress={() => handleChange(field.name, value === "1" ? "0" : "1")}>
            {value === "1" && <Text style={{ color: "#fff" }}>✓</Text>}
          </TouchableOpacity>
        </View>
      );
    }

    if ((field.uitype === 7 || field.uitype === 71) && field.type !== "string") {
      return (
        <View key={field.name} style={qStyles.fieldContainer}>
          <Text style={qStyles.label}>{field.label}{(field.mandatory || field.required) && <Text style={qStyles.required}> *</Text>}</Text>
          <TextInput style={qStyles.input} value={String(value ?? "")} placeholder={field.label} keyboardType="numeric" onChangeText={(t) => handleChange(field.name, t.replace(/[^0-9.-]/g, ""))} />
        </View>
      );
    }

    if (type === "email" || field.uitype === 85) {
      return (
        <View key={field.name} style={qStyles.fieldContainer}>
          <Text style={qStyles.label}>{field.label}{(field.mandatory || field.required) && <Text style={qStyles.required}> *</Text>}</Text>
          <TextInput style={qStyles.input} value={value} placeholder={field.label} keyboardType="email-address" autoCapitalize="none" onChangeText={(t) => handleChange(field.name, t)} />
        </View>
      );
    }

    if (type === "phone" || field.uitype === 86) {
      return (
        <View key={field.name} style={qStyles.fieldContainer}>
          <Text style={qStyles.label}>{field.label}{(field.mandatory || field.required) && <Text style={qStyles.required}> *</Text>}</Text>
          <TextInput style={qStyles.input} value={value} placeholder={field.label} keyboardType="phone-pad" onChangeText={(t) => handleChange(field.name, t)} />
        </View>
      );
    }

    return (
      <View key={field.name} style={qStyles.fieldContainer}>
        <Text style={qStyles.label}>{field.label}{(field.mandatory || field.required) && <Text style={qStyles.required}> *</Text>}</Text>
        <TextInput style={qStyles.input} value={value} placeholder={field.label} onChangeText={(t) => handleChange(field.name, t)} />
      </View>
    );
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={qStyles.backdrop} activeOpacity={1} onPress={onClose} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={qStyles.modalWrapper} pointerEvents="box-none">
        <View style={qStyles.modalBox}>
          <View style={qStyles.modalHeader}>
            <Text style={qStyles.modalTitle}>+ Création : {moduleLabel || module}</Text>
            <View style={qStyles.headerActions}>
              <TouchableOpacity style={qStyles.saveIconBtn} onPress={handleSave} disabled={saving}>
                {saving ? <ActivityIndicator size="small" color="#fff" /> : <Text style={qStyles.saveIconText}>✓</Text>}
              </TouchableOpacity>
              <TouchableOpacity style={qStyles.closeBtn} onPress={onClose}>
                <Text style={qStyles.closeBtnText}>✕</Text>
              </TouchableOpacity>
            </View>
          </View>
          <ScrollView style={qStyles.modalBody} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
            {loading ? (
              <View style={qStyles.loaderBox}>
                <ActivityIndicator size="large" color="#0F766E" />
                <Text style={{ marginTop: 8, color: "#6B7280" }}>Chargement des champs...</Text>
              </View>
            ) : (
              <>
                {fields.map((f) => renderQField(f))}
                <View style={qStyles.fullFormRow}>
                  <Text style={qStyles.fullFormText}>Pour plus de champs →</Text>
                  <TouchableOpacity onPress={() => { onClose(); navigation.push("DynamicAddScreen", { module }); }}>
                    <Text style={qStyles.fullFormLink}>Formulaire complet</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/* ─────────────────────────────────────────────
   MAIN SCREEN — EDIT
───────────────────────────────────────────── */
export default function CalendarEditScreen({ navigation, route }: Props) {
  // ── Params attendus depuis la navigation ──
  // route.params.recordId  → ID du record à éditer (obligatoire)
  // route.params.activitytype → "Events" | "Tasks" (optionnel, détecté depuis le record)
  const recordId: string      = route?.params?.recordId ?? route?.params?.id ?? "";
  const activitytypeParam     = route?.params?.activitytype as "Events" | "Tasks" | undefined;

  const [activitytype, setActivitytype] = useState<"Events" | "Tasks">(activitytypeParam ?? "Events");
  const [fields,     setFields]     = useState<any[]>([]);
  const [form,       setForm]       = useState<any>({});
  const [users,      setUsers]      = useState<any[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [saving,     setSaving]     = useState(false);
  const [openSelect, setOpenSelect] = useState<string | null>(null);
  const [search,     setSearch]     = useState("");
  const [showDate,   setShowDate]   = useState<string | null>(null);

  const [quickCreateModule, setQuickCreateModule] = useState("");
  const [quickCreateField,  setQuickCreateField]  = useState("");
  const [showQuickCreate,   setShowQuickCreate]   = useState(false);

  const moduleLabel = activitytype === "Tasks" ? "Tâche" : "Événement";

  useEffect(() => {
    if (!recordId) {
      Alert.alert("Erreur", "Aucun identifiant de record fourni.");
      navigation.goBack();
      return;
    }
    navigation.setOptions({ title: `Modifier ${moduleLabel}` });
    load();
  }, [recordId]);

  /* ── Chargement des champs + du record existant ── */
  // CalendarEditScreen.tsx — ONLY changes in load() function

const load = async () => {
  try {
    setLoading(true);

    const result = await getRecordCalendar(recordId);
    if (!result) {
      Alert.alert("Erreur", "Record introuvable.");
      navigation.goBack();
      return;
    }
    const record = result?.data ?? result;

    const detectedType: "Events" | "Tasks" =
      activitytypeParam ??
      (record.activitytype === "Task" || record.activitytype === "Tasks"
        ? "Tasks"
        : "Events");
    setActivitytype(detectedType);

    const raw = await getCalendarFields(detectedType);
    setFields(raw);

    const init: any = {};

    raw.forEach((f: any) => {
      let recordValue = record[f.name];

      // ✅ FIX: reference object → extraire le label + stocker l'id
      if (
        recordValue !== null &&
        recordValue !== undefined &&
        typeof recordValue === "object" &&
        !Array.isArray(recordValue)
      ) {
        // Stocker l'id raw pour le PUT
        init[f.name] = String(recordValue.raw ?? recordValue.id ?? "");
        // Stocker le label pour l'affichage dans ReferenceField
        init[`${f.name}_label`] =
          recordValue.value ?? recordValue.label ?? recordValue.name ?? "";
      } else if (recordValue !== undefined && recordValue !== null) {
        init[f.name] = recordValue;
      } else {
        init[f.name] = f.defaultValue ?? "";
      }

      if (f.uitype === 56 && init[f.name] === "") init[f.name] = "0";
    });

    // Normaliser les booleans
    raw.forEach((f: any) => {
      if (f.type === "boolean" || f.uitype === 56) {
        const v = init[f.name];
        init[f.name] =
          v === true || v === 1 || v === "1" || v === "true" || v === "Oui" || v === "Yes"
            ? "1"
            : "0";
      }
    });

    init.id = recordId;

    // Labels existants dans le record (suffixes _label / ename)
    Object.keys(record).forEach((k) => {
      if (k.endsWith("_label") || k.endsWith("ename")) {
        init[k] = record[k];
      }
    });

    setForm(init);

    const us = await getUsersList();
    setUsers(Array.isArray(us) ? us : []);
  } catch (e) {
    console.log("CalendarEditScreen load error", e);
    Alert.alert("Erreur", "Impossible de charger le record.");
  } finally {
    setLoading(false);
  }
};

  const handleChange = (fieldName: string, value: any, label?: string) => {
    setForm((prev: any) => ({
      ...prev,
      [fieldName]: value,
      [`${fieldName}_label`]: label ?? prev[`${fieldName}_label`],
    }));
  };

  const handleSave = async () => {
  const missing = fields
    .filter((f) => (f.mandatory || f.required) && !form[f.name])
    .map((f) => f.label);
  if (missing.length) {
    Alert.alert("Champs obligatoires manquants", missing.join("\n"));
    return;
  }

  try {
    setSaving(true);
    // Nettoyer le payload avant envoi
    const payload: any = { ...form };
    fields.forEach((f) => {
      if (f.type === "boolean" || f.uitype === 56) {
        const v = payload[f.name];
        payload[f.name] =
          v === true || v === 1 || v === "1" || v === "true" || v === "Oui" || v === "Yes"
            ? "1"
            : "0";
      }
    });

    const res = await updateCalendarRecord(recordId, payload);
    const data = res?.data ?? res;

    const success =
      data?.result?.id ||
      data?.result?.record_id ||
      data?.result?.crmid ||
      data?.success === true ||
      res?.status === 200;

    if (success) {
      Alert.alert("Succès", "Record mis à jour avec succès", [
        { text: "OK", onPress: () => navigation.goBack() },
      ]);
    } else {
      Alert.alert("Erreur", data?.error?.message || "Erreur lors de la mise à jour");
    }
  } catch (e: any) {
    console.log("CalendarEditScreen save error", e?.response?.data || e);
    Alert.alert("Erreur", e?.response?.data?.error?.message || "Erreur lors de la mise à jour");
  } finally {
    setSaving(false);
  }
};

  const renderLabel = (field: any) => (
    <Text style={styles.label}>
      {field.label}
      {(field.mandatory || field.required) && <Text style={styles.required}> *</Text>}
    </Text>
  );

  const renderField = (field: any) => {
    const value = form[field.name] ?? null;
    const type  = getFieldComponent(field);

    const isUserField =
      field.name === "assigned_user_id" ||
      field.name === "smownerid" ||
      field.type === "owner" ||
      field.type === "sharedOwner" ||
      field.uitype === 53 ||
      field.uitype === 52;

    const isRefField = !isUserField && isReferenceField(field);

    /* ---------- USER ---------- */
    if (isUserField) {
      const isOpen   = openSelect === field.name;
      const filtered = users.filter((u) =>
        (u.recordLabel || "").toLowerCase().includes(search.toLowerCase())
      );
      return (
        <View key={field.name} style={styles.fieldContainer}>
          {renderLabel(field)}
          <TouchableOpacity
            style={styles.dropdown}
            onPress={() => { setOpenSelect(isOpen ? null : field.name); setSearch(""); }}
          >
            <View style={styles.dropdownHeader}>
              <Text style={styles.dropdownText}>
                {users.find((u) => u.id === value)?.recordLabel || "Sélectionner un utilisateur"}
              </Text>
              <Text style={styles.arrow}>{isOpen ? "▲" : "▼"}</Text>
            </View>
          </TouchableOpacity>
          {isOpen && (
            <View style={styles.selectBox}>
              <TextInput
                style={styles.searchInput}
                placeholder="Rechercher..."
                value={search}
                onChangeText={setSearch}
              />
              <ScrollView style={{ maxHeight: 200 }} nestedScrollEnabled>
                {filtered.map((u: any) => (
                  <TouchableOpacity
                    key={u.id}
                    style={styles.option}
                    onPress={() => { handleChange(field.name, u.id, u.recordLabel); setOpenSelect(null); }}
                  >
                    <Text>{u.recordLabel}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}
        </View>
      );
    }

    /* ---------- REFERENCE ---------- */
    if (isRefField) {
      return (
        <View key={field.name} style={styles.referenceWrapper}>
          <ReferenceField
            field={field}
            value={value}
            valueLabel={form[`${field.name}_label`] || form[`${field.name}ename`] || ""}
            onSelect={(id, lbl) => handleChange(field.name, id, lbl)}
            onQuickCreate={(mod) => {
              setQuickCreateModule(mod);
              setQuickCreateField(field.name);
              setShowQuickCreate(true);
            }}
            styleVariant="main"
          />
        </View>
      );
    }

    /* ---------- MULTISELECT ---------- */
    if (field.uitype === 33 || field.uitype === 34) {
      const options  = Array.isArray(field.picklistvalues)
        ? field.picklistvalues
        : Object.values(field.picklistvalues);
      const selected: string[] = value
        ? (Array.isArray(value) ? value : String(value).split(","))
        : [];
      return (
        <View key={field.name} style={styles.fieldContainer}>
          {renderLabel(field)}
          <View style={styles.multiselectContainer}>
            {(options as any[]).map((opt: any, i: number) => {
              const val = typeof opt === "string" ? opt : opt.value;
              const lbl = typeof opt === "string" ? opt : opt.label;
              const sel = selected.includes(val);
              return (
                <TouchableOpacity
                  key={i}
                  style={[styles.multiselectOption, sel && styles.multiselectSelected]}
                  onPress={() => {
                    let next = [...selected];
                    if (sel) next = next.filter((v) => v !== val); else next.push(val);
                    handleChange(field.name, next.join(","));
                  }}
                >
                  <Text style={sel ? styles.multiselectTextSelected : styles.multiselectText}>{lbl}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      );
    }

    /* ---------- PICKLIST ---------- */
    if (field.picklistvalues) {
      const options = Array.isArray(field.picklistvalues)
        ? field.picklistvalues
        : Object.values(field.picklistvalues);
      const isOpen  = openSelect === field.name;
      return (
        <View key={field.name} style={styles.fieldContainer}>
          {renderLabel(field)}
          <TouchableOpacity
            style={styles.dropdown}
            onPress={() => { setOpenSelect(isOpen ? null : field.name); setSearch(""); }}
          >
            <View style={styles.dropdownHeader}>
              <Text style={styles.dropdownText}>{value || "Sélectionner une option"}</Text>
              <Text style={styles.arrow}>{isOpen ? "▲" : "▼"}</Text>
            </View>
          </TouchableOpacity>
          {isOpen && (
            <View style={styles.selectBox}>
              <TextInput
                style={styles.searchInput}
                placeholder="Rechercher..."
                value={search}
                onChangeText={setSearch}
              />
              <ScrollView style={{ maxHeight: 200 }} nestedScrollEnabled>
                {(options as any[]).map((opt: any, i: number) => {
                  const lbl = typeof opt === "string" ? opt : opt?.label || opt?.value || "";
                  const val = typeof opt === "string" ? opt : opt?.value || opt?.label || "";
                  return (
                    <TouchableOpacity
                      key={`${field.name}_${i}`}
                      style={styles.option}
                      onPress={() => { handleChange(field.name, val); setOpenSelect(null); }}
                    >
                      <Text>{lbl}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}
        </View>
      );
    }

    /* ---------- DATE ---------- */
    if (type === "date" || field.uitype === 5 || field.uitype === 6 || field.uitype === 23) {
      return (
        <View key={field.name} style={styles.fieldContainer}>
          {renderLabel(field)}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <TouchableOpacity
              style={[styles.input, { flex: 1 }]}
              onPress={() => setShowDate(field.name)}
            >
              <Text>{value ? new Date(value).toLocaleDateString() : "Choisir une date"}</Text>
            </TouchableOpacity>
            {value ? (
              <TouchableOpacity
                onPress={() => handleChange(field.name, "")}
                style={{ backgroundColor: "#EF4444", paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8 }}
              >
                <Text style={{ color: "#fff", fontWeight: "600" }}>✕</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          {showDate === field.name && (
            <DateTimePicker
              value={value ? new Date(value) : new Date()}
              mode="date"
              display={Platform.OS === "ios" ? "default" : "calendar"}
              onChange={(event, selectedDate) => {
                if (event.type === "dismissed") { setShowDate(null); return; }
                setShowDate(null);
                if (!selectedDate) return;
                handleChange(field.name, selectedDate.toISOString().split("T")[0]);
              }}
            />
          )}
        </View>
      );
    }

    /* ---------- BOOLEAN ---------- */
    if (field.type === "boolean" || field.uitype === 56) {
      return (
        <View key={field.name} style={styles.fieldContainer}>
          {renderLabel(field)}
          <TouchableOpacity
            style={[styles.checkbox, value === "1" && { backgroundColor: "#0F766E" }]}
            onPress={() => handleChange(field.name, value === "1" ? "0" : "1")}
          >
            {value === "1" && <Text style={{ color: "#fff" }}>✓</Text>}
          </TouchableOpacity>
        </View>
      );
    }

    /* ---------- NUMERIC ---------- */
    if ((field.uitype === 7 || field.uitype === 71) && field.type !== "string") {
      return (
        <View key={field.name} style={styles.fieldContainer}>
          {renderLabel(field)}
          <TextInput
            style={styles.input}
            value={String(value ?? "")}
            placeholder={field.label}
            keyboardType="numeric"
            onChangeText={(t) => handleChange(field.name, t.replace(/[^0-9.-]/g, ""))}
          />
        </View>
      );
    }

    /* ---------- EMAIL ---------- */
    if (type === "email" || field.uitype === 85) {
      return (
        <View key={field.name} style={styles.fieldContainer}>
          {renderLabel(field)}
          <TextInput
            style={styles.input}
            value={value}
            placeholder={field.label}
            keyboardType="email-address"
            autoCapitalize="none"
            onChangeText={(t) => handleChange(field.name, t)}
          />
        </View>
      );
    }

    /* ---------- PHONE ---------- */
    if (type === "phone" || field.uitype === 86) {
      return (
        <View key={field.name} style={styles.fieldContainer}>
          {renderLabel(field)}
          <TextInput
            style={styles.input}
            value={value}
            placeholder={field.label}
            keyboardType="phone-pad"
            onChangeText={(t) => handleChange(field.name, t)}
          />
        </View>
      );
    }

    /* ---------- TEXTAREA ---------- */
    if (type === "textarea" || field.uitype === 19 || field.uitype === 20) {
      return (
        <View key={field.name} style={styles.fieldContainer}>
          {renderLabel(field)}
          <TextInput
            style={[styles.input, { height: 100, textAlignVertical: "top" }]}
            value={value}
            placeholder={field.label}
            multiline
            numberOfLines={4}
            onChangeText={(t) => handleChange(field.name, t)}
          />
        </View>
      );
    }

    /* ---------- TIME ---------- */
    if (field.uitype === 14 || field.type === "time") {
      return (
        <View key={field.name} style={styles.fieldContainer}>
          {renderLabel(field)}
          <TextInput
            style={styles.input}
            value={value || ""}
            placeholder="HH:MM"
            onChangeText={(t) => handleChange(field.name, t)}
          />
        </View>
      );
    }

    /* ---------- INTEGER / DURATION ---------- */
    if (field.uitype === 63 || field.type === "integer") {
      return (
        <View key={field.name} style={styles.fieldContainer}>
          {renderLabel(field)}
          <TextInput
            style={styles.input}
            value={String(value ?? "")}
            placeholder={field.label}
            keyboardType="numeric"
            onChangeText={(t) => handleChange(field.name, t.replace(/[^0-9]/g, ""))}
          />
        </View>
      );
    }

    /* ---------- MEETING URL ---------- */
    if (field.type === "meetingUrl" || field.uitype === 326) {
      return (
        <View key={field.name} style={styles.fieldContainer}>
          {renderLabel(field)}
          <TextInput
            style={styles.input}
            value={value || ""}
            placeholder="https://..."
            keyboardType="url"
            autoCapitalize="none"
            onChangeText={(t) => handleChange(field.name, t)}
          />
        </View>
      );
    }

    /* ---------- REMINDER ---------- */
    if (field.type === "reminder" || field.uitype === 30) {
      return (
        <View key={field.name} style={styles.fieldContainer}>
          {renderLabel(field)}
          <TextInput
            style={styles.input}
            value={value || ""}
            placeholder="ex: 15 (minutes avant)"
            keyboardType="numeric"
            onChangeText={(t) => handleChange(field.name, t)}
          />
        </View>
      );
    }

    /* ---------- RECURRENCE ---------- */
    if (field.type === "recurrence" || field.uitype === 342) {
      return null;
    }

    /* ---------- DEFAULT TEXT ---------- */
    return (
      <View key={field.name} style={styles.fieldContainer}>
        {renderLabel(field)}
        <TextInput
          style={styles.input}
          value={value}
          placeholder={field.label}
          onChangeText={(t) => handleChange(field.name, t)}
        />
      </View>
    );
  };

  if (loading) {
    return (
      <View style={styles.loader}>
        <ActivityIndicator size="large" color="#0F766E" />
        <Text style={{ marginTop: 12, color: "#6B7280" }}>Chargement du record...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView
          contentContainerStyle={{ padding: 20, paddingBottom: 100 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.title}>Modifier {moduleLabel}</Text>
          {fields.map((f) => renderField(f))}
        </ScrollView>

        <View style={styles.footer}>
          <TouchableOpacity style={styles.cancelButton} onPress={() => navigation.goBack()}>
            <Text>Annuler</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.saveButton} onPress={handleSave} disabled={saving}>
            {saving
              ? <ActivityIndicator size="small" color="#fff" />
              : <Text style={{ color: "#fff", fontWeight: "600" }}>Enregistrer</Text>
            }
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      <QuickCreateModal
        visible={showQuickCreate}
        module={quickCreateModule}
        navigation={navigation}
        onClose={() => setShowQuickCreate(false)}
        onCreated={(newId, newLabel) => {
          if (quickCreateField) handleChange(quickCreateField, newId, newLabel);
          setShowQuickCreate(false);
        }}
      />
    </SafeAreaView>
  );
}

/* ─────────────────────────────────────────────
   STYLES (identiques à CalendarAddScreen)
───────────────────────────────────────────── */
const styles = StyleSheet.create({
  container:         { flex: 1, backgroundColor: "#F9FAFB" },
  title:             { fontSize: 22, fontWeight: "700", marginTop: 40, marginBottom: 20 },
  fieldContainer:    { marginBottom: 18 },
  referenceWrapper:  { marginBottom: 18, zIndex: 100, elevation: 100 },
  label:             { fontSize: 14, marginBottom: 6, fontWeight: "600" },
  required:          { color: "red", fontWeight: "bold" },
  input: {
    backgroundColor: "#fff", borderRadius: 10, height: 48,
    paddingHorizontal: 12, borderWidth: 1, borderColor: "#E5E7EB", justifyContent: "center",
  },
  dropdown:          { backgroundColor: "#fff", borderRadius: 10, borderWidth: 1, borderColor: "#E5E7EB", padding: 14 },
  dropdownHeader:    { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  dropdownText:      { fontSize: 14 },
  arrow:             { fontSize: 16, color: "#6B7280" },
  selectBox:         { backgroundColor: "#fff", borderRadius: 10, borderWidth: 1, borderColor: "#E5E7EB", marginTop: 4 },
  searchInput:       { borderBottomWidth: 1, borderColor: "#E5E7EB", padding: 10 },
  option:            { padding: 14, borderBottomWidth: 1, borderColor: "#eee" },
  checkbox:          { width: 28, height: 28, borderWidth: 1, borderColor: "#ccc", borderRadius: 4, justifyContent: "center", alignItems: "center" },
  multiselectContainer: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  multiselectOption: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, backgroundColor: "#F3F4F6", borderWidth: 1, borderColor: "#E5E7EB" },
  multiselectSelected:  { backgroundColor: "#0F766E", borderColor: "#0F766E" },
  multiselectText:      { color: "#374151" },
  multiselectTextSelected: { color: "#FFFFFF", fontWeight: "600" },
  footer:        { flexDirection: "row", justifyContent: "space-between", padding: 15, borderTopWidth: 1, borderColor: "#E5E7EB", backgroundColor: "#FFF" },
  cancelButton:  { flex: 1, backgroundColor: "#E5E7EB", padding: 15, borderRadius: 12, alignItems: "center", marginRight: 10 },
  saveButton:    { flex: 1, backgroundColor: "#0F766E", padding: 15, borderRadius: 12, alignItems: "center" },
  loader:        { flex: 1, justifyContent: "center", alignItems: "center" },
});

const qStyles = StyleSheet.create({
  backdrop:       { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.5)" },
  modalWrapper:   { flex: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 16 },
  modalBox:       { width: "100%", maxHeight: "85%", backgroundColor: "#fff", borderRadius: 16, overflow: "hidden", shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 20, elevation: 10 },
  modalHeader:    { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderColor: "#F3F4F6" },
  modalTitle:     { fontSize: 16, fontWeight: "700", color: "#111827", flex: 1 },
  headerActions:  { flexDirection: "row", gap: 8, alignItems: "center" },
  saveIconBtn:    { backgroundColor: "#0F766E", width: 36, height: 36, borderRadius: 8, justifyContent: "center", alignItems: "center" },
  saveIconText:   { color: "#fff", fontSize: 18, fontWeight: "700" },
  closeBtn:       { backgroundColor: "#F3F4F6", width: 36, height: 36, borderRadius: 8, justifyContent: "center", alignItems: "center" },
  closeBtnText:   { fontSize: 16, color: "#6B7280", fontWeight: "600" },
  modalBody:      { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 },
  loaderBox:      { paddingVertical: 40, alignItems: "center" },
  fieldContainer: { marginBottom: 16 },
  label:          { fontSize: 13, marginBottom: 5, fontWeight: "600", color: "#374151" },
  required:       { color: "red" },
  input:          { backgroundColor: "#F9FAFB", borderRadius: 8, height: 44, paddingHorizontal: 12, borderWidth: 1, borderColor: "#E5E7EB" },
  dropdown:       { backgroundColor: "#F9FAFB", borderRadius: 8, borderWidth: 1, borderColor: "#E5E7EB", padding: 12 },
  dropdownHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  dropdownText:   { fontSize: 14, color: "#374151" },
  arrow:          { fontSize: 14, color: "#6B7280" },
  selectBox:      { backgroundColor: "#fff", borderRadius: 8, borderWidth: 1, borderColor: "#E5E7EB", marginTop: 4 },
  searchInput:    { borderBottomWidth: 1, borderColor: "#E5E7EB", padding: 10, fontSize: 14 },
  option:         { padding: 12, borderBottomWidth: 1, borderColor: "#F3F4F6" },
  checkbox:       { width: 28, height: 28, borderWidth: 1, borderColor: "#ccc", borderRadius: 4, justifyContent: "center", alignItems: "center" },
  fullFormRow:    { flexDirection: "row", justifyContent: "center", alignItems: "center", paddingVertical: 16, gap: 6 },
  fullFormText:   { color: "#9CA3AF", fontSize: 13 },
  fullFormLink:   { color: "#4F46E5", fontSize: 13, fontWeight: "600" },
});

const makeRefStyles = (modal: boolean) =>
  StyleSheet.create({
    container:              { marginBottom: 0 },
    label:                  { fontSize: modal ? 13 : 14, fontWeight: "600", marginBottom: modal ? 5 : 6, color: modal ? "#374151" : "#111827" },
    required:               { color: "red" },
    mainButton:             { flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: modal ? "#F9FAFB" : "#fff", borderRadius: modal ? 8 : 10, borderWidth: 1, borderColor: "#E5E7EB", paddingHorizontal: modal ? 12 : 14, paddingVertical: modal ? 11 : 13 },
    mainButtonText:         { fontSize: 14, color: "#374151", flex: 1 },
    arrow:                  { fontSize: modal ? 12 : 14, color: "#6B7280", marginLeft: modal ? 6 : 8 },
    panel:                  { backgroundColor: "#fff", borderRadius: modal ? 8 : 10, borderWidth: 1, borderColor: "#E5E7EB", overflow: "visible" },
    refBar:                 { flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderColor: "#E5E7EB", overflow: "visible", zIndex: 10 },
    modWrapper:             { position: "relative", zIndex: 9999, elevation: 9999, overflow: "visible" },
    modBtn:                 { flexDirection: "row", alignItems: "center", paddingHorizontal: modal ? 10 : 12, paddingVertical: modal ? 11 : 13, borderRightWidth: 1, borderColor: "#E5E7EB" },
    modBtnText:             { fontSize: modal ? 12 : 13, fontWeight: "600", color: "#111827" },
    modBtnArrow:            { fontSize: modal ? 10 : 11, color: "#6B7280", marginLeft: 4 },
    moduleDropdown:         { position: "absolute", top: modal ? 44 : 48, left: 0, zIndex: 9999, elevation: 9999, backgroundColor: "#fff", borderRadius: 8, borderWidth: 1, borderColor: "#E5E7EB", minWidth: modal ? 140 : 150, shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 8 },
    moduleOption:           { paddingVertical: modal ? 10 : 11, paddingHorizontal: modal ? 12 : 14, borderBottomWidth: 1, borderColor: "#F3F4F6" },
    moduleOptionActive:     { backgroundColor: "#0F766E" },
    moduleOptionText:       { fontSize: modal ? 13 : 14, color: "#374151" },
    moduleOptionTextActive: { color: "#fff", fontWeight: "600" },
    searchInput:            { flex: 1, fontSize: modal ? 13 : 14, color: "#111827", paddingVertical: modal ? 9 : 11, paddingHorizontal: modal ? 8 : 10 },
    actions:                { flexDirection: "row", alignItems: "center", paddingRight: 6, gap: 4 },
    iconBtn:                { width: modal ? 30 : 34, height: modal ? 30 : 34, borderRadius: modal ? 6 : 8, backgroundColor: "#F3F4F6", justifyContent: "center", alignItems: "center" },
    iconBtnText:            { fontSize: modal ? 13 : 14 },
    addBtn:                 { backgroundColor: "#0F766E" },
    addBtnText:             { fontSize: modal ? 18 : 20, color: "#fff", fontWeight: "700", lineHeight: modal ? 20 : 22 },
    results:                { maxHeight: modal ? 250 : 320 },
    resultItem:             { paddingVertical: modal ? 10 : 12, paddingHorizontal: modal ? 12 : 14, borderBottomWidth: 1, borderColor: "#F3F4F6" },
    resultText:             { fontSize: modal ? 13 : 14, color: "#111827" },
    hint:                   { padding: modal ? 12 : 14, color: "#9CA3AF", fontSize: modal ? 12 : 13, textAlign: "center" },
    loadMoreBtn:            { alignItems: "center", paddingVertical: modal ? 10 : 12, borderTopWidth: 1, borderColor: "#E5E7EB", backgroundColor: "#F9FAFB" },
    loadMoreText:           { fontSize: modal ? 12 : 13, color: "#0F766E", fontWeight: "600" },
    closePanel:             { alignItems: "center", paddingVertical: 12, borderTopWidth: 1, borderColor: "#F3F4F6" },
    closePanelText:         { fontSize: 14, color: "#6B7280" },
  });

const refStyles      = makeRefStyles(false);
const refModalStyles = makeRefStyles(true);