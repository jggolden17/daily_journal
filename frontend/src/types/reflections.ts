export type ReflectionType = 'weekly' | 'monthly';

export interface ReflectionEntry {
  id?: string;
  userId: string;
  type: ReflectionType;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  content: string;
  writtenAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ReflectionMetrics {
  id?: string;
  userId: string;
  type: ReflectionType;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  satisfaction: number | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface ReflectionAvailabilityPeriod {
  id: string;
  startDate: string;
  endDate: string;
}

export interface ReflectionAvailability {
  reflectionType: ReflectionType;
  startDate: string;
  endDate: string;
  periods: ReflectionAvailabilityPeriod[];
}

export interface ReflectionNavigation {
  previous?: ReflectionAvailabilityPeriod | null;
  next?: ReflectionAvailabilityPeriod | null;
}
