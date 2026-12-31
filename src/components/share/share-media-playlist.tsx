import type { ShareObjectItem } from '@shared/schemas'
import { useQuery } from '@tanstack/react-query'
import { Music, Video } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FilePreviewContent, type PreviewFile } from '@/components/preview/file-preview-content'
import { Button } from '@/components/ui/button'
import { ApiError, buildShareObjectUrl, listShareMedia, resolveSharePreviewUrl } from '@/lib/api'
import { getPreviewType } from '@/lib/file-types'
import { formatSize } from '@/lib/format'
import { cn } from '@/lib/utils'

export function ShareMediaPlaylist({
  token,
  previewOnly,
  onPasswordRequired,
}: {
  token: string
  previewOnly: boolean
  onPasswordRequired?: () => void
}) {
  const { t } = useTranslation()
  const [activeRef, setActiveRef] = useState<string | null>(null)
  const media = useQuery({
    queryKey: ['share-media', token],
    queryFn: async () => {
      try {
        return await listShareMedia(token)
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) onPasswordRequired?.()
        throw error
      }
    },
    retry: false,
  })
  const items = media.data?.items ?? []
  const current = items.find((item) => item.ref === activeRef) ?? items[0] ?? null
  const grant = useQuery({
    queryKey: ['share-preview', token, current?.ref],
    queryFn: () => resolveSharePreviewUrl(token, current!.ref),
    enabled: !!current,
    retry: false,
  })

  const file: PreviewFile | null = useMemo(() => {
    if (!current) return null
    return {
      id: current.ref,
      name: current.name,
      type: current.type,
      size: current.size ?? 0,
      downloadUrl: buildShareObjectUrl(token, current.ref),
      previewUrl: grant.data,
      allowDownload: !previewOnly,
    }
  }, [current, grant.data, previewOnly, token])

  if (media.isPending) return <p className="py-10 text-center text-muted-foreground">{t('common.loading')}</p>
  if (media.isError) {
    return <p className="py-10 text-center text-sm text-muted-foreground">{t('share.loadError')}</p>
  }
  if (items.length === 0) {
    return <p className="py-10 text-center text-sm text-muted-foreground">{t('share.mediaEmpty')}</p>
  }

  const previewType = current ? getPreviewType(current.name, current.type) : 'unsupported'

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      <section className="overflow-hidden rounded-xl border bg-background">
        <div className="border-b px-4 py-3">
          <p className="truncate text-sm font-medium">{current?.name}</p>
        </div>
        <div className="h-[60dvh] min-h-[320px] bg-canvas">
          {file && grant.data ? (
            <FilePreviewContent file={file} previewType={previewType} allowDownload={!previewOnly} />
          ) : (
            <p className="p-6 text-center text-sm text-muted-foreground">{t('common.loading')}</p>
          )}
        </div>
      </section>
      <ol className="max-h-[70dvh] space-y-1 overflow-auto rounded-xl border bg-background p-2">
        {items.map((item, index) => (
          <li key={item.ref}>
            <MediaRow
              item={item}
              index={index}
              active={item.ref === current?.ref}
              onPlay={() => setActiveRef(item.ref)}
            />
          </li>
        ))}
      </ol>
    </div>
  )
}

function MediaRow({
  item,
  index,
  active,
  onPlay,
}: {
  item: ShareObjectItem
  index: number
  active: boolean
  onPlay: () => void
}) {
  const { t } = useTranslation()
  const kind = getPreviewType(item.name, item.type)
  const Icon = kind === 'video' ? Video : Music
  return (
    <button
      type="button"
      onClick={onPlay}
      className={cn(
        'flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-accent',
        active && 'bg-primary/10',
      )}
    >
      <span className="w-5 text-xs text-muted-foreground">{index + 1}</span>
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">{item.name}</span>
      <span className="text-xs text-muted-foreground">{formatSize(item.size ?? 0)}</span>
      <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={onPlay}>
        {t('share.mediaPlay')}
      </Button>
    </button>
  )
}
