// src/services/imageApi.ts
import API from "./api";
import AsyncStorage from "@react-native-async-storage/async-storage";

export const getImageMeta = async (module: string, record: string) => {
  try {
    const res = await API.put(
      `/file.php?module=${module}&action=MultiImage&record=${record}&field=imagename`,
      null
    );
    return res.data;
  } catch (e: any) {
    console.log("meta error", e?.response?.status);
    return null;
  }
};

export const getImageUrl = (img: any): string | null => {
  if (!img) return null;
  try {
    const baseURL = API.defaults.baseURL || "";
    if (typeof img === "object" && img.postData) {
      const { module, record, key, actionName = "MultiImage", field = "imagename" } = img.postData;
      if (!module || !record || !key) return null;
      return `${baseURL}/Files?module=${module}&actionName=${actionName}&field=${field}&record=${record}&key=${key}`;
    }
    if (typeof img === "object") {
      const module = img.module || "Accounts";
      const record = img.record || img.id;
      const key = img.key;
      if (record && key) {
        return `${baseURL}/Files?module=${module}&actionName=MultiImage&field=imagename&record=${record}&key=${key}`;
      }
    }
    if (typeof img === "string") {
      if (img.startsWith("http")) return img;
      return `${baseURL}/uploads/${img}`;
    }
  } catch (e) {
    console.log("getImageUrl error", e);
  }
  return null;
};

export const fetchImageWithAuth = async (img: any): Promise<string | null> => {
  if (!img) return null;
  try {
    if (typeof img === "string" && img.startsWith("file://")) return img;
    if (typeof img === "object" && img.uri && img.uri.startsWith("file://")) return img.uri;

    const postData = img.postData || img;
    const { module, record, key, actionName = "MultiImage", field = "imagename" } = postData;

    if (!module || !record || !key) {
      console.log("MISSING PARAMS:", { module, record, key });
      return null;
    }

    const formData = new FormData();
    formData.append("module", module);
    formData.append("actionName", actionName);
    formData.append("field", field);
    formData.append("record", String(record));
    formData.append("key", key);

    const response = await API.put(`/Files`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
      responseType: "arraybuffer",
    });

    const bytes = new Uint8Array(response.data);
    let binary = "";
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);

    const base64 = btoa(binary);
    const type = response.headers["content-type"] || "image/jpeg";
    return `data:${type};base64,${base64}`;
  } catch (e: any) {
    console.log("image error:", e?.response?.status, e?.message);
    return null;
  }
};

export const uploadImage = async (
  module: string,
  record: string,
  image: any
): Promise<{ data: any; localUri: string | null }> => {
  try {
    const formData = new FormData();
    formData.append("module", module);
    formData.append("record", record);
    formData.append("field", "imagename");
    formData.append("file", {
      uri: image.uri,
      name: image.name || "photo.jpg",
      type: image.type || "image/jpeg",
    } as any);

    const res = await API.post(
      `/file.php?action=MultiImage`,
      formData,
      { headers: { "Content-Type": "multipart/form-data" } }
    );

    console.log("IMAGE UPLOADED:", res.data);

    if (!res.data || res.data.status !== 1) {
      return { data: res.data, localUri: null };
    }

    const uploadedMeta = res.data.result || res.data;
    const imageKey =
      uploadedMeta?.key ||
      uploadedMeta?.[0]?.key ||
      (Array.isArray(uploadedMeta) && uploadedMeta[0]?.key) ||
      null;

    let finalUri: string | null = null;

    if (imageKey) {
      const postData = { module, record, key: imageKey, actionName: "MultiImage", field: "imagename" };
      const base64 = await fetchImageWithAuth({ postData });
      if (base64) {
        finalUri = base64;
        console.log("✅ Fetched server image after upload");
      }
    }

    if (!finalUri) {
      finalUri = image.uri;
      console.log("✅ Using local URI as fallback");
    }

    if (finalUri) {
      await AsyncStorage.setItem(`img_local_${record}`, finalUri);
      console.log(`✅ Image persisted to AsyncStorage: img_local_${record}`);
    }

    return { data: res.data, localUri: finalUri };
  } catch (err: any) {
    console.log("UPLOAD IMAGE ERROR:", err?.response?.data || err);
    if (image?.uri) {
      await AsyncStorage.setItem(`img_local_${record}`, image.uri);
      console.log(`✅ Local URI persisted as fallback: img_local_${record}`);
      return { data: null, localUri: image.uri };
    }
    return { data: null, localUri: null };
  }
};