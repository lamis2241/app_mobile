import { useState, useEffect } from "react";
import { getModuleLabelFr, getModuleLabel, subscribeToLabels } from "../services/moduleApi";

export const useModuleLabel = (module: string): string => {
  const [label, setLabel] = useState("");

  useEffect(() => {
    if (!module) return;

    const updateLabel = () => {
      const cached = getModuleLabelFr(module);
      setLabel(cached);
    };

    updateLabel();

    const unsubscribe = subscribeToLabels(updateLabel);

    getModuleLabel(module).then((l) => {
      if (l) setLabel(l);
    });

    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [module]);

  return label;
};