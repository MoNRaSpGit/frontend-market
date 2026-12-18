declare const __APP_VERSION__: string;
declare const __APP_RELEASE_SHA__: string;
declare const __APP_RELEASE_CREATED_AT__: string | null;
declare const __APP_RESTART_LEVEL__: number;

export type FrontendBuildMeta = {
  version: string;
  releaseSha: string;
  releaseCreatedAt: string | null;
  environment: string;
  restartLevel?: number;
};

export const FRONTEND_BUILD_INFO: FrontendBuildMeta = {
  version: __APP_VERSION__,
  releaseSha: __APP_RELEASE_SHA__,
  releaseCreatedAt: __APP_RELEASE_CREATED_AT__,
  environment: import.meta.env.MODE,
  restartLevel: __APP_RESTART_LEVEL__
};

export async function fetchPublishedFrontendBuildMeta() {
  const response = await fetch(`${import.meta.env.BASE_URL}app-build.json?ts=${Date.now()}`, {
    cache: "no-store",
    headers: {
      Accept: "application/json"
    }
  });

  if (!response.ok) {
    throw new Error("No se pudo cargar metadata del frontend");
  }

  return (await response.json()) as FrontendBuildMeta;
}
