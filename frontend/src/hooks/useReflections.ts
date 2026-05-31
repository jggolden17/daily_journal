import { useCallback, useEffect, useMemo, useState } from "react";
import { reflectionsApi } from "../api/reflections";
import type {
  ReflectionAvailability,
  ReflectionEntry,
  ReflectionMetrics,
  ReflectionNavigation,
  ReflectionType,
} from "../types/reflections";

export function useReflectionAvailability(
  type: ReflectionType,
  startDate: string,
  endDate: string,
) {
  const [availability, setAvailability] =
    useState<ReflectionAvailability | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAvailability = useCallback(async () => {
    if (!startDate || !endDate) {
      setAvailability({
        reflectionType: type,
        startDate,
        endDate,
        periods: [],
      });
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await reflectionsApi.getAvailability(
        type,
        startDate,
        endDate,
      );
      setAvailability(data);
    } catch (error) {
      console.error("Failed to load reflection availability:", error);
      setAvailability({
        reflectionType: type,
        startDate,
        endDate,
        periods: [],
      });
    } finally {
      setLoading(false);
    }
  }, [type, startDate, endDate]);

  useEffect(() => {
    loadAvailability();
  }, [loadAvailability]);

  return {
    availability,
    loading,
    refresh: loadAvailability,
  };
}

export function useReflection(
  type: ReflectionType,
  startDate: string,
  endDate: string,
) {
  const [reflection, setReflection] = useState<ReflectionEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadReflection = useCallback(async () => {
    if (!startDate || !endDate) {
      setReflection(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await reflectionsApi.getReflection(type, startDate, endDate);
      setReflection(data);
    } catch (error) {
      console.error("Failed to load reflection:", error);
      setReflection(null);
    } finally {
      setLoading(false);
    }
  }, [type, startDate, endDate]);

  useEffect(() => {
    loadReflection();
  }, [loadReflection]);

  const saveReflection = useCallback(async (entry: ReflectionEntry) => {
    setSaving(true);
    try {
      const saved = await reflectionsApi.upsertReflection(entry);
      setReflection(saved);
      return saved;
    } finally {
      setSaving(false);
    }
  }, []);

  return {
    reflection,
    loading,
    saving,
    saveReflection,
    refresh: loadReflection,
  };
}

export function useReflectionMetrics(
  type: ReflectionType,
  startDate: string,
  endDate: string,
) {
  const [metrics, setMetrics] = useState<ReflectionMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadMetrics = useCallback(async () => {
    if (!startDate || !endDate) {
      setMetrics(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await reflectionsApi.getMetrics(type, startDate, endDate);
      setMetrics(data);
    } catch (error) {
      console.error("Failed to load reflection metrics:", error);
      setMetrics(null);
    } finally {
      setLoading(false);
    }
  }, [type, startDate, endDate]);

  useEffect(() => {
    loadMetrics();
  }, [loadMetrics]);

  const saveMetrics = useCallback(async (updated: ReflectionMetrics) => {
    setSaving(true);
    try {
      const saved = await reflectionsApi.upsertMetrics(updated);
      setMetrics(saved);
      return saved;
    } finally {
      setSaving(false);
    }
  }, []);

  return {
    metrics,
    loading,
    saving,
    saveMetrics,
    refresh: loadMetrics,
  };
}

export function useReflectionNavigation(
  type: ReflectionType,
  startDate: string,
) {
  const [navigation, setNavigation] = useState<ReflectionNavigation>({});
  const [loading, setLoading] = useState(true);

  const loadNavigation = useCallback(async () => {
    if (!startDate) {
      setNavigation({});
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await reflectionsApi.getNavigation(type, startDate);
      setNavigation(data);
    } catch (error) {
      console.error("Failed to load reflection navigation:", error);
      setNavigation({});
    } finally {
      setLoading(false);
    }
  }, [type, startDate]);

  useEffect(() => {
    loadNavigation();
  }, [loadNavigation]);

  return useMemo(
    () => ({
      navigation,
      loading,
      refresh: loadNavigation,
    }),
    [navigation, loading, loadNavigation],
  );
}
