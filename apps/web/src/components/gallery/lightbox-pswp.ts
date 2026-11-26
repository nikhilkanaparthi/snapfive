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

/**
 * PhotoSwipe lightbox over short-lived signed web-size URLs. The download
 * button asks the API for a fresh signed URL (original or web, per role).
 */
export function openLightbox(slides: SlideData[], index: number, canDownload: boolean) {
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
  lightbox.on('close', () => setTimeout(() => lightbox.destroy(), 400));
  lightbox.init();
  lightbox.loadAndOpen(index);
}
