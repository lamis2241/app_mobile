// src/services/loginApi.ts
import API, { setAuthToken } from "./api";
import AsyncStorage from "@react-native-async-storage/async-storage";

// ── Recupere un token admin ──────────────────────────────────────────────────
// Utilise les credentials admin stockes dans AsyncStorage (sauvegardes lors du
// premier login admin). Sert comme fallback pour chercher le userId des users
// normaux qui n'ont pas acces a /Users/RecordsList avec leur propre token.
export const getAdminToken = async (
  adminEmail?: string,
  adminPassword?: string
): Promise<string | null> => {
  try {
    // Utilise les params passes ou recupere depuis AsyncStorage
    const email    = adminEmail    ?? await AsyncStorage.getItem("ADMIN_EMAIL")    ?? "";
    const password = adminPassword ?? await AsyncStorage.getItem("ADMIN_PASSWORD") ?? "";
    if (!email || !password) return null;

    const res = await API.post("/Users/Login", {
      userName: email,
      password,
      code: "",
      params: { language: "fr-FR" },
    });
    return res?.data?.result?.token || null;
  } catch {
    return null;
  }
};

// ── Login principal de l'utilisateur ────────────────────────────────────────
// Retourne { status:1, token, userId, profile } en cas de succes,
// ou { status:0, error } en cas d'echec.
// La difficulte : l'API VtigerCRM ne retourne pas toujours le userId dans la
// reponse de login → on essaie 5 strategies differentes pour le retrouver.
export const loginUser = async (email: string, password: string) => {
  try {
    // ── Appel login ──────────────────────────────────────────────────────────
    const response = await API.post("/Users/Login", {
      userName: email,
      password,
      code: "",
      params: { language: "fr-FR" },
    });

    const res = response.data;
    console.log("LOGIN RESPONSE:", JSON.stringify(res?.result, null, 2));

    // Echec d'authentification retourne par le serveur
    if (res?.status !== 1) {
      return {
        status: 0,
        error: { message: res?.error?.message || "Email ou mot de passe incorrect" },
      };
    }

    // Token de session obligatoire pour toutes les requetes suivantes
    const token = res?.result?.token;
    if (!token) return { status: 0, error: { message: "Token manquant" } };

    // Injecte le token dans l'instance axios globale
    setAuthToken(token);

    // Detecte si l'utilisateur est admin pour sauvegarder ses credentials
    // (necessaire pour recuperer userId des autres users via admin token)
    const isAdmin =
      res?.result?.type === "Administrator" ||
      res?.result?.is_admin === "Yes" ||
      res?.result?.super_user === "1" ||
      res?.result?.super_user === 1;

    if (isAdmin) {
      // Sauvegarde pour reutilisation dans getAdminToken()
      await AsyncStorage.multiSet([
        ["ADMIN_EMAIL", email],
        ["ADMIN_PASSWORD", password],
      ]);
      console.log("Credentials admin sauvegardes");
    }

    // Role de l'utilisateur : plusieurs champs possibles selon la version CRM
    const loginRoleName: string =
      res?.result?.role_name ||
      res?.result?.ACLRoles_name ||
      res?.result?.aclroles_name ||
      res?.result?.user_role ||
      "";

    // ── Strategie 0 : userId direct dans la reponse login ───────────────────
    // Certaines versions de l'API retournent l'id directement
    let userId: string | null =
      res?.result?.id        != null ? String(res.result.id)        :
      res?.result?.user_id   != null ? String(res.result.user_id)   :
      res?.result?.userId    != null ? String(res.result.userId)    :
      res?.result?.record_id != null ? String(res.result.record_id) :
      null;

    if (userId) {
      console.log("userId trouve directement dans login response:", userId);
    }

    // ── Strategie 1 : /Users/RecordsList avec le token utilisateur ───────────
    // Cherche l'enregistrement dont email ou nom correspond a l'utilisateur connecte
    if (!userId) {
      try {
        const listRes = await API.get("/Users/RecordsList", {
          headers: { "X-TOKEN": token },
        });
        const records = listRes?.data?.result?.records || {};
        const fullName = res?.result?.name || "";

        const match = Object.entries(records).find(([, u]: any) =>
          u.user_name === email ||
          u.email1   === email  ||
          `${u.first_name || ""} ${u.last_name || ""}`.trim() === fullName.trim()
        );

        if (match) {
          userId = match[0]; // La cle de l'objet records est l'ID
          console.log("userId trouve via user token:", userId);
        }
      } catch (e: any) {
        console.log("RecordsList via user token:", e?.response?.status);
      }
    }

    // ── Strategie 2 : /Users/RecordsList avec token admin ───────────────────
    // Si le user n'a pas acces a RecordsList, on utilise un token admin
    if (!userId) {
      try {
        const adminToken = await getAdminToken();
        if (adminToken) {
          const listRes = await API.get("/Users/RecordsList", {
            headers: { "X-TOKEN": adminToken },
          });
          const records = listRes?.data?.result?.records || {};
          const match = Object.entries(records).find(([, u]: any) =>
            u.user_name === email || u.email1 === email
          );
          if (match) {
            userId = match[0];
            console.log("userId trouve via admin token:", userId);
          }
        }
      } catch (e: any) {
        console.log("RecordsList via admin token:", e?.response?.status);
      }
    }

    // ── Strategie 3 : /Users/Me ──────────────────────────────────────────────
    // Endpoint dedie au user courant, disponible sur certaines versions CRM
    if (!userId) {
      try {
        const meRes = await API.get("/Users/Me", {
          headers: { "X-TOKEN": token },
        });
        const meData = meRes?.data?.result;
        userId = meData?.id != null ? String(meData.id) : meData?.data?.id != null ? String(meData.data.id) : null;
        if (userId) {
          console.log("userId trouve via /Users/Me:", userId);
        }
      } catch {
        console.log("/Users/Me non disponible");
      }
    }

    // ── Strategie 4 : /Users/Record sans ID → retourne le user courant ───────
    if (!userId) {
      try {
        const meRes = await API.get("/Users/Record", {
          headers: { "X-TOKEN": token },
        });
        const meResult = meRes?.data?.result;
        userId = meResult?.id != null ? String(meResult.id) : null;
        if (userId) console.log("userId trouve via /Users/Record:", userId);
      } catch (e: any) {
        console.log("/Users/Record:", e?.response?.status);
      }
    }

    // ── Strategie 5 : RecordsList avec filtres email/username ────────────────
    // Derniere tentative : filtre direct par email ou username dans la query
    if (!userId) {
      const adminToken = await getAdminToken();
      const tryToken = adminToken || token;
      // On essaie plusieurs formats de filtre car l'API n'est pas uniforme
      const filterVariants = [
        { where: `email1='${email}'` },
        { where: `user_name='${email}'` },
        { email1: email },
        { user_name: email },
      ];
      for (const params of filterVariants) {
        if (userId) break;
        try {
          const res = await API.get("/Users/RecordsList", {
            headers: { "X-TOKEN": tryToken },
            params,
          });
          const records = res?.data?.result?.records || {};
          const ids = Object.keys(records);
          if (ids.length > 0) {
            userId = ids[0];
            console.log("userId via RecordsList filtre:", userId, params);
          }
        } catch {}
      }
      if (!userId) console.log("RecordsList filtre: tous echoues");
    }

    // ── Recuperation du profil complet ───────────────────────────────────────
    // Une fois le userId connu, on charge le profil pour avoir nom, email, role...
    let profile: any = null;

    if (userId) {
      try {
        // On prefere le token admin pour eviter les restrictions d'acces
        const useToken = (await getAdminToken()) || token;
        const profileRes = await API.get(`/Users/Record/${userId}`, {
          headers: { "X-TOKEN": useToken },
        });
        const resultTop = profileRes?.data?.result;
        const raw = resultTop?.data || resultTop || null;

        if (raw) {
          // Le role peut etre dans plusieurs champs selon la version CRM
          const role_name: string =
            resultTop?.ACLRoles_name ||
            resultTop?.aclroles_name ||
            raw?.ACLRoles_name ||
            raw?.aclroles_name ||
            (typeof raw?.roleid === "string" && raw.roleid.trim()
              ? raw.roleid.trim()
              : "") ||
            raw?.title ||
            "";

          profile = { ...raw, role_name };
          console.log("Profile charge:", profile?.first_name, "| role:", role_name);
        }
      } catch (e: any) {
        console.log("Profile fetch:", e?.response?.status);
      }
    }

    // ── Profil minimal de secours ────────────────────────────────────────────
    // Si le fetch profil a echoue, on construit un profil depuis la reponse login
    if (!profile) {
      const nameParts = (res?.result?.name || "").split(" ");
      profile = {
        ...(res?.result || {}),
        first_name: res?.result?.first_name || nameParts[0] || "",
        last_name:  res?.result?.last_name  || nameParts.slice(1).join(" ") || "",
        user_name:  email,
        role_name:  loginRoleName,
      };
    } else if (!profile.role_name && loginRoleName) {
      // Comble le role manquant avec celui de la reponse login
      profile = { ...profile, role_name: loginRoleName };
    }

    if (!userId) console.warn("userId toujours introuvable apres tous les essais");

    return { status: 1, token, userId, profile };

  } catch (error: any) {
    const httpStatus = error?.response?.status;

    // Mauvais credentials
    if (httpStatus === 401 || httpStatus === 403) {
      return {
        status: 0,
        error: { message: "Email ou mot de passe incorrect" },
      };
    }

    // Erreur reseau (pas de connexion internet ou serveur inaccessible)
    if (!error?.response || error?.message?.includes("Network") || error?.code === "ERR_NETWORK") {
      throw error; // Re-throw pour que LoginScreen affiche "pas de connexion"
    }

    // Erreur serveur generique
    return {
      status: 0,
      error: {
        message: error?.response?.data?.error?.message || "Erreur serveur. Reessayez plus tard.",
      },
    };
  }
};
