import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { getAlbumPhotos, getMyPhotos } from "@/api";
import { STATIC_QUERY_META } from "@/api/query-client";
import { useToast } from "@/components/common/Toast";
import { QUERY_KEYS } from "@/constants";
import type { PhotosPage } from "@/dto";
import { hapticFeedback } from "@/utils/haptics.utils";
import type { PhotoSelectionStore } from "./usePhotoSelection";

/** Selecting whole events is offered in the mobile app only, not in the web build. */
export const canSelectAlbum = Platform.OS !== "web";

/**
 * Where a screen's photos come from. "library": the gallery and the album screens, where an event means its whole
 * album. "mine": the user's own photos (face recognition), where an event means only the user's photos in it.
 */
export type SelectionScope = "library" | "mine";

type ImageRef = { id: string; albumId: number | null };

const albumImagesKey = (albumId: number) => [
  ...QUERY_KEYS.photos.albumPhotos(albumId),
  "images",
];
const myImagesKey = [...QUERY_KEYS.photos.mine, "images"];

/**
 * Every image of a paginated list, including the pages the grid has not loaded: only the lightweight list pages are
 * fetched (no thumbnails, no originals). Videos are left out, as they cannot be saved from the app.
 */
const fetchAllImages = async (
  fetchPage: (cursor?: string) => Promise<PhotosPage>,
) => {
  const images: ImageRef[] = [];
  let cursor: string | undefined;
  do {
    const page = await fetchPage(cursor);
    for (const photo of page.photos) {
      if (photo.media_type === "image") {
        images.push({ id: photo.id, albumId: photo.album_id });
      }
    }
    cursor = page.next_cursor ?? undefined;
  } while (cursor);
  return images;
};

const imagesQuery = (scope: SelectionScope, albumId: number | null) =>
  scope === "mine"
    ? {
        queryKey: myImagesKey,
        queryFn: () => fetchAllImages(getMyPhotos),
        // The user's photos change as matching progresses or a photo is rejected.
        staleTime: 2 * 60 * 1000,
      }
    : {
        queryKey: albumImagesKey(albumId as number),
        queryFn: () =>
          fetchAllImages((cursor) => getAlbumPhotos(albumId as number, cursor)),
        staleTime: 10 * 60 * 1000,
      };

/** The ids a "select" targets: an event (albumId) or, in "mine" with no albumId, all the user's photos. */
const pickIds = (
  images: ImageRef[],
  scope: SelectionScope,
  albumId: number | null,
) =>
  (scope === "mine" && albumId !== null
    ? images.filter((image) => image.albumId === albumId)
    : images
  ).map((image) => image.id);

const fetchIds = async (
  queryClient: QueryClient,
  scope: SelectionScope,
  albumId: number | null,
) => {
  const images = await queryClient.fetchQuery({
    ...imagesQuery(scope, albumId),
    meta: STATIC_QUERY_META,
  });
  return pickIds(images, scope, albumId);
};

const cachedIds = (
  queryClient: QueryClient,
  scope: SelectionScope,
  albumId: number | null,
) => {
  if (scope === "library" && albumId === null) return undefined;
  const images = queryClient.getQueryData<ImageRef[]>(
    imagesQuery(scope, albumId).queryKey,
  );
  return images && pickIds(images, scope, albumId);
};

/**
 * Selects (or deselects) many photos at once in a screen's selection: an event (`toggleAlbum`) or, in "mine", every
 * photo of the user (`toggleAll`).
 */
export const useSelectAlbum = (
  store: PhotoSelectionStore | undefined,
  onLimit?: () => void,
  scope: SelectionScope = "library",
) => {
  const { t } = useTranslation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [loadingAlbum, setLoadingAlbum] = useState<number | null>(null);
  // Read at call time: the callback keeps one identity, so memoised grid rows never re-render for it.
  const latest = useRef({ onLimit, toast, t, busy: false });
  latest.current = { ...latest.current, onLimit, toast, t };

  const toggle = useCallback(
    async (albumId: number | null) => {
      if (!store || store.locked || latest.current.busy) return;
      latest.current.busy = true;
      setLoadingAlbum(albumId);
      const cached = cachedIds(queryClient, scope, albumId);
      // The bar shows up at once while the list of photos loads.
      if (!cached || !store.hasAll(cached)) store.enter();
      try {
        const ids = await fetchIds(queryClient, scope, albumId);
        if (store.hasAll(ids)) {
          store.removeMany(ids);
          hapticFeedback.light();
          return;
        }
        const refused = store.addMany(ids);
        hapticFeedback.medium();
        if (refused > 0) latest.current.onLimit?.();
      } catch {
        latest.current.toast(
          latest.current.t("photos.selection.selectAllFailed"),
          "destructive",
        );
      } finally {
        latest.current.busy = false;
        setLoadingAlbum(null);
      }
    },
    [store, queryClient, scope],
  );

  const toggleAlbum = useCallback(
    (albumId: number) => toggle(albumId),
    [toggle],
  );
  const toggleAll = useCallback(() => toggle(null), [toggle]);

  return { toggleAlbum, toggleAll, loadingAlbum };
};

/**
 * Whether every photo targeted is selected, from the ids already fetched: "Select all" then reads "Deselect". An event
 * (albumId), or in "mine" with no albumId, all the user's photos.
 */
export const useAlbumFullySelected = (
  store: PhotoSelectionStore | undefined,
  albumId: number | null,
  scope: SelectionScope = "library",
) => {
  const queryClient = useQueryClient();
  return useSyncExternalStore(
    useCallback(
      (listener: () => void) => (store ? store.subscribe(listener) : () => {}),
      [store],
    ),
    () => {
      if (!store) return false;
      const ids = cachedIds(queryClient, scope, albumId);
      return !!ids && store.hasAll(ids);
    },
  );
};
