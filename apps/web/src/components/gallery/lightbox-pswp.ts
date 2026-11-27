'use client';

import PhotoSwipeLightbox from 'photoswipe/lightbox';
import 'photoswipe/style.css';
import { api } from '@/lib/api';

export interface SlideData {
  id: string;
  src: string;
  width: number;
  height: number;
  alt: string;
}

const DOWNLOAD_ICON =
  '<svg aria-hidden="true" class="pswp__icn" viewBox="0 0 32 32" width="32" height="32"><path d="M16 6v14m0 0-5-5m5 5 5-5M8 24h16" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const DELETE_ICON =
  '<svg aria-hidden="true" class="pswp__icn" viewBox="0 0 32 32" width="32" height="32"><path d="M9 10h14m-9-3h4m-7 3 .8 14h8.4L21 10m-7 4v7m4-7v7" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/**
 * PhotoSwipe lightbox over short-lived signed web-size URLs. The download
 * button asks the API for a fresh signed URL (original or web, per role).
 * The delete button (owners) closes the viewer first, so the confirm dialog
 * and any "sign in again" prompt aren't hidden behind it.
 */
export function openLightbox(
  slides: SlideData[],
  index: number,
  opts: { canDownload: boolean; onDelete?: (photoId: string) => void },
) {
  const { canDownload, onDelete } = opts;
  const lightbox = new PhotoSwipeLightbox({
    dataSource: slides,
    index,
    pswpModule: () => import('photoswipe'),
    bgOpacity: 0.95,
    showHideAnimationType: 'fade',
  });
  if (canDownload) {
    lightbox.on('uiRegister', () => {
      lightbox.pswp?.ui?.registerElement({
        name: 'download',
        order: 8,
        isButton: true,
        title: 'Download',
        html: DOWNLOAD_ICON,
        onClick: async (_e, _el, pswp) => {
          const id = (pswp.currSlide?.data as unknown as SlideData).id;
          try {
            const { url } = await api<{ url: string }>(`/photos/${id}/download`);
            window.location.href = url; // attachment disposition → download, not navigation
          } catch {
            /* permission errors are already enforced server-side */
          }
        },
      });
    });
  }
  if (onDelete) {
    lightbox.on('uiRegister', () => {
      lightbox.pswp?.ui?.registerElement({
        name: 'delete',
        order: 9,
        isButton: true,
        title: 'Move to trash',
        html: DELETE_ICON,
        onClick: (_e, _el, pswp) => {
          const id = (pswp.currSlide?.data as unknown as SlideData).id;
          pswp.close();
          setTimeout(() => onDelete(id), 450); // after the close animation
        },
      });
    });
  }
  lightbox.on('close', () => setTimeout(() => lightbox.destroy(), 400));
  lightbox.init();
  lightbox.loadAndOpen(index);
}
