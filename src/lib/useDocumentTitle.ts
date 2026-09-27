import { useEffect } from 'react'

const APP_NAME = 'Walden · Pizarra'

/** Pone el título de la pestaña ("Pizarras · Walden · Pizarra") mientras el componente está montado. */
export function useDocumentTitle(title: string | null | undefined): void {
  useEffect(() => {
    const prev = document.title
    document.title = title ? `${title} · ${APP_NAME}` : APP_NAME
    return () => {
      document.title = prev
    }
  }, [title])
}
