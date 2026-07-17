import { config, isDemoMode } from "./config";
import { createDemoJob, demoPlaces, getDemoJob } from "./demo-data";
import { accessToken } from "./supabase";
import type { AnalysisJob, SavedPlace } from "./types";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await accessToken();
  const response = await fetch(`${config.apiUrl}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...init?.headers,
    },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.detail ?? `Request failed (${response.status}).`);
  }
  return response.json() as Promise<T>;
}

export async function submitAnalysis(reelUrl: string): Promise<AnalysisJob> {
  if (isDemoMode) return createDemoJob(reelUrl);
  return request<AnalysisJob>("/v1/jobs", {
    method: "POST",
    body: JSON.stringify({ reel_url: reelUrl }),
  });
}

export async function getAnalysis(id: string): Promise<AnalysisJob> {
  if (isDemoMode) return getDemoJob(id);
  return request<AnalysisJob>(`/v1/jobs/${id}`);
}

export async function listPlaces(): Promise<SavedPlace[]> {
  if (isDemoMode) return demoPlaces;
  return request<SavedPlace[]>("/v1/places");
}
