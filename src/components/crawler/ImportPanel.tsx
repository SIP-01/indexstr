import { useEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent, KeyboardEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  FileText,
  Globe,
  Loader2,
  Plus,
  Rocket,
  Search,
  Tags,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { TOPIC_VOCABULARY } from '@/crawler/enrich';
import {
  deleteImportedList,
  loadImportedLists,
  MAX_IMPORT_FILE_BYTES,
  normalizeTopicTags,
  parseUrlDataset,
  saveImportedList,
  type ImportedList,
} from '@/crawler/imports';
import { cn } from '@/lib/utils';

type Status = { kind: 'success' | 'warning' | 'error'; message: string };
type SortMode = 'newest' | 'largest' | 'name';

interface ImportPanelProps {
  ready: boolean;
  isRunning: boolean;
  onStart: () => void;
  onSeed: (
    urls: string[],
    onProgress?: (done: number, total: number) => void,
    options?: { topics?: string[] },
  ) => Promise<number>;
}

function StatusLine({ status }: { status: Status | null }) {
  if (!status) return null;
  const Icon = status.kind === 'success' ? CheckCircle2 : AlertCircle;
  return (
    <p className={cn(
      'flex items-start gap-2 text-xs',
      status.kind === 'success' ? 'text-primary' : status.kind === 'warning' ? 'text-chart-4' : 'text-destructive',
    )}>
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>{status.message}</span>
    </p>
  );
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

export function ImportPanel({ ready, isRunning, onStart, onSeed }: ImportPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [name, setName] = useState('');
  const [rawText, setRawText] = useState('');
  const [sourceFileName, setSourceFileName] = useState('');
  const [topics, setTopics] = useState<string[]>([]);
  const [topicSearch, setTopicSearch] = useState('');
  const [customTopic, setCustomTopic] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lists, setLists] = useState<ImportedList[]>([]);
  const [loadingLists, setLoadingLists] = useState(true);
  const [progressById, setProgressById] = useState<Record<string, { done: number; total: number }>>({});
  const [status, setStatus] = useState<Status | null>(null);
  const [filterTopic, setFilterTopic] = useState('all');
  const [sortMode, setSortMode] = useState<SortMode>('newest');

  const preview = useMemo(() => parseUrlDataset(rawText), [rawText]);
  const suggestions = useMemo(() => {
    const query = topicSearch.trim().toLowerCase();
    return TOPIC_VOCABULARY
      .filter((topic) => !topics.includes(topic) && (!query || topic.includes(query)))
      .slice(0, 16);
  }, [topicSearch, topics]);

  const availableFilters = useMemo(
    () => [...new Set(lists.flatMap((list) => list.topics))].sort(),
    [lists],
  );

  const visibleLists = useMemo(() => {
    const filtered = lists.filter((list) =>
      filterTopic === 'all' || list.topics.includes(filterTopic),
    );
    return filtered.sort((a, b) => {
      if (sortMode === 'largest') return b.urls.length - a.urls.length;
      if (sortMode === 'name') return a.name.localeCompare(b.name);
      return b.createdAt - a.createdAt;
    });
  }, [lists, filterTopic, sortMode]);

  const refreshLists = async () => {
    setLists(await loadImportedLists());
  };

  useEffect(() => {
    let cancelled = false;
    void loadImportedLists()
      .then((saved) => {
        if (!cancelled) setLists(saved);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setStatus({ kind: 'error', message: error instanceof Error ? error.message : 'Could not load local imports.' });
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingLists(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const setFile = async (file: File | undefined) => {
    if (!file) return;
    setStatus(null);
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      setStatus({ kind: 'error', message: 'File is larger than the 10 MB import limit. Split the URL list into smaller files.' });
      return;
    }
    try {
      const text = await file.text();
      setRawText(text);
      setSourceFileName(file.name);
      setName((current) => current.trim() ? current : file.name.replace(/\.[^.]+$/, '').slice(0, 80));
      setStatus({ kind: 'success', message: 'File read locally. Review the URL preview and topic tags before saving.' });
    } catch (error) {
      setStatus({ kind: 'error', message: error instanceof Error ? error.message : 'Could not read this file.' });
    }
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    void setFile(event.dataTransfer.files?.[0]);
  };

  const addTopic = (value: string) => {
    const normalized = normalizeTopicTags([...topics, value]);
    if (normalized.length === topics.length) {
      setStatus({ kind: 'warning', message: topics.length >= 8 ? 'SIP-01 observations support at most eight topic tags per page.' : 'That tag is invalid or already selected.' });
      return;
    }
    setTopics(normalized);
    setTopicSearch('');
    setStatus(null);
  };

  const handleCustomTopicKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter' && event.key !== ',') return;
    event.preventDefault();
    const values = customTopic.split(',').map((value) => value.trim()).filter(Boolean);
    let next = topics;
    for (const value of values) next = normalizeTopicTags([...next, value]);
    setTopics(next);
    setCustomTopic('');
  };

  const handleSave = async () => {
    setStatus(null);
    if (preview.urls.length === 0) {
      setStatus({ kind: 'error', message: 'No usable HTTP or HTTPS URLs found. Upload a URL list or paste links first.' });
      return;
    }
    setSaving(true);
    try {
      const saved = await saveImportedList({
        name,
        urls: preview.urls,
        topics,
        ...(sourceFileName ? { sourceFileName } : {}),
      });
      setLists((current) => [saved, ...current]);
      setName('');
      setRawText('');
      setSourceFileName('');
      setTopics([]);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setStatus({
        kind: 'success',
        message: 'Saved ' + saved.urls.length.toLocaleString() + ' unique URLs locally. Nothing is published until you press Index now and start the crawler.',
      });
    } catch (error) {
      setStatus({ kind: 'error', message: error instanceof Error ? error.message : 'Could not save this import.' });
    } finally {
      setSaving(false);
    }
  };

  const indexList = async (list: ImportedList) => {
    setStatus(null);
    setProgressById((current) => ({ ...current, [list.id]: { done: 0, total: list.urls.length } }));
    try {
      const queued = await onSeed(
        list.urls,
        (done, total) => setProgressById((current) => ({ ...current, [list.id]: { done, total } })),
        { topics: list.topics },
      );
      setStatus({
        kind: queued > 0 ? 'success' : 'warning',
        message: '"' + list.name + '": ' + queued.toLocaleString() + ' URLs queued. Existing, invalid and non-public targets are skipped by the crawler. ' +
          (queued > 0 && !isRunning ? 'Press Start Crawling to begin publishing SIP-01 observations.' : ''),
      });
    } catch (error) {
      setStatus({ kind: 'error', message: error instanceof Error ? error.message : 'Could not queue this list.' });
    } finally {
      setProgressById((current) => {
        const next = { ...current };
        delete next[list.id];
        return next;
      });
    }
  };

  const removeList = async (list: ImportedList) => {
    try {
      await deleteImportedList(list.id);
      await refreshLists();
      setStatus({ kind: 'success', message: 'Removed "' + list.name + '" from this device. Previously published SIP-01 observations are unaffected.' });
    } catch (error) {
      setStatus({ kind: 'error', message: error instanceof Error ? error.message : 'Could not delete the local list.' });
    }
  };

  return (
    <div className="space-y-5">
      <Card className="overflow-hidden border-primary/30">
        <CardHeader>
          <div className="flex items-center gap-2">
            <div className="rounded-lg bg-primary/10 p-2 text-primary"><Upload className="h-5 w-5" /></div>
            <div>
              <CardTitle className="text-lg">Import a link dataset</CardTitle>
              <CardDescription>Drop a URL list, choose a file, or paste links. Indexstr turns each accepted URL into a crawl job and a SIP-01 observation after it is fetched.</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="import-name">Dataset name</Label>
            <Input id="import-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. SIP-01 ecosystem, Open Knowledge, Nostr services" maxLength={80} />
          </div>

          <div
            role="button"
            tabIndex={0}
            aria-label="Drop a URL list file here or choose a file"
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') fileInputRef.current?.click(); }}
            onDragEnter={(event) => { event.preventDefault(); setIsDragging(true); }}
            onDragOver={(event) => { event.preventDefault(); setIsDragging(true); }}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDragging(false); }}
            onDrop={onDrop}
            className={cn(
              'cursor-pointer rounded-xl border-2 border-dashed px-5 py-8 text-center transition-colors',
              isDragging ? 'border-primary bg-primary/10' : 'border-border bg-muted/20 hover:border-primary/60 hover:bg-muted/40',
            )}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.csv,.json,.md,.tsv,text/*,application/json"
              className="hidden"
              onChange={(event) => void setFile(event.target.files?.[0])}
            />
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Upload className="h-6 w-6" />
            </div>
            <p className="font-semibold">{isDragging ? 'Drop the dataset to import' : 'Drag & drop your URL dataset'}</p>
            <p className="mt-1 text-sm text-muted-foreground">or tap to browse · TXT, CSV, JSON, Markdown, TSV · max 10 MB</p>
            {sourceFileName && (
              <Badge variant="secondary" className="mt-3 gap-1">
                <FileText className="h-3 w-3" /> {sourceFileName}
              </Badge>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="import-text">Or paste URLs / a link manifest</Label>
            <Textarea
              id="import-text"
              rows={5}
              value={rawText}
              onChange={(event) => { setRawText(event.target.value); setSourceFileName(''); setStatus(null); }}
              placeholder={'https://0xprivacy.online\nhttps://orbstr.ai\nhttps://github.com/SIP-01\n\nCSV, JSON and Markdown links are also detected.'}
              className="font-mono text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg bg-muted/50 p-3">
              <p className="text-2xl font-semibold tabular-nums">{preview.urls.length.toLocaleString()}</p>
              <p className="text-xs text-muted-foreground">Unique URLs</p>
            </div>
            <div className="rounded-lg bg-muted/50 p-3">
              <p className="text-2xl font-semibold tabular-nums">{preview.duplicates.toLocaleString()}</p>
              <p className="text-xs text-muted-foreground">Duplicates</p>
            </div>
            <div className="rounded-lg bg-muted/50 p-3">
              <p className="text-2xl font-semibold tabular-nums">{preview.invalid.toLocaleString()}</p>
              <p className="text-xs text-muted-foreground">Invalid URLs</p>
            </div>
            <div className="rounded-lg bg-muted/50 p-3">
              <p className="text-2xl font-semibold tabular-nums">50k</p>
              <p className="text-xs text-muted-foreground">Import limit</p>
            </div>
          </div>

          {preview.truncated && <p className="text-xs text-chart-4">This dataset exceeded 50,000 unique URLs and was safely capped. Split larger datasets into multiple imports.</p>}
          {preview.urls.length > 0 && (
            <div className="rounded-lg border bg-card p-3">
              <p className="mb-2 flex items-center gap-2 text-xs font-medium text-muted-foreground"><Globe className="h-3.5 w-3.5" /> Preview · first five normalized URLs</p>
              <div className="space-y-1">
                {preview.urls.slice(0, 5).map((url) => <p key={url} className="truncate font-mono text-xs">{url}</p>)}
              </div>
            </div>
          )}

          <div className="space-y-3 rounded-lg border p-4">
            <div className="flex items-center gap-2">
              <Tags className="h-4 w-4 text-primary" />
              <div>
                <p className="text-sm font-semibold">Topic taxonomy</p>
                <p className="text-xs text-muted-foreground">Apply dataset-level topics to every page. Indexstr also derives page-level topics from page metadata.</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {topics.map((topic) => (
                <Badge key={topic} variant="default" className="gap-1">
                  {topic}
                  <button type="button" aria-label={'Remove ' + topic} onClick={() => setTopics((current) => current.filter((value) => value !== topic))}>
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              ))}
              {topics.length === 0 && <span className="text-xs text-muted-foreground">No manual tags selected — automatic classification remains enabled.</span>}
            </div>
            <div className="flex gap-2">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input value={topicSearch} onChange={(event) => setTopicSearch(event.target.value)} placeholder="Search canonical topics…" className="pl-9" />
              </div>
              <div className="flex min-w-0 flex-1 gap-1">
                <Input value={customTopic} onChange={(event) => setCustomTopic(event.target.value)} onKeyDown={handleCustomTopicKey} placeholder="Custom tag + Enter" />
                <Button type="button" variant="outline" size="icon" aria-label="Add custom tag" disabled={!customTopic.trim() || topics.length >= 8} onClick={() => { addTopic(customTopic); setCustomTopic(''); }}>
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {suggestions.map((topic) => (
                <Button key={topic} type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={topics.length >= 8} onClick={() => addTopic(topic)}>
                  + {topic}
                </Button>
              ))}
              {suggestions.length === 0 && <p className="text-xs text-muted-foreground">No matching suggestions. Add a custom SIP-01 topic tag.</p>}
            </div>
            <p className="text-xs text-muted-foreground">{topics.length}/8 manual tags · lowercase hyphenated values · standard SIP-01 searchable <code>t</code> tags</p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => void handleSave()} disabled={!ready || saving || preview.urls.length === 0} className="gap-2">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Database className="h-4 w-4" />}
              Save dataset locally
            </Button>
            <p className="text-xs text-muted-foreground">Importing does not upload the file or publish events. Only the URL observations are published when crawled.</p>
          </div>
          <StatusLine status={status} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg">Your indexing library</CardTitle>
              <CardDescription>Saved datasets stay in this browser. Filter by topic, sort by size or date, then queue one for indexing.</CardDescription>
            </div>
            <Badge variant="secondary">{lists.length} dataset{lists.length === 1 ? '' : 's'}</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_180px]">
            <Select value={filterTopic} onValueChange={setFilterTopic}>
              <SelectTrigger><SelectValue placeholder="Filter by topic" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All topics</SelectItem>
                {availableFilters.map((topic) => <SelectItem key={topic} value={topic}>{topic}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={sortMode} onValueChange={(value) => setSortMode(value as SortMode)}>
              <SelectTrigger><SelectValue placeholder="Sort datasets" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="newest">Newest first</SelectItem>
                <SelectItem value="largest">Largest first</SelectItem>
                <SelectItem value="name">Name A–Z</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {loadingLists ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading local datasets…</div>
          ) : visibleLists.length === 0 ? (
            <div className="py-10 text-center">
              <Database className="mx-auto mb-3 h-10 w-10 text-muted-foreground/30" />
              <p className="text-sm font-medium">{lists.length === 0 ? 'Your library is empty' : 'No datasets match this topic'}</p>
              <p className="mt-1 text-xs text-muted-foreground">Upload a link manifest or paste URLs above. Your imported lists will appear here.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleLists.map((list) => {
                const progress = progressById[list.id];
                return (
                  <div key={list.id} className="space-y-3 rounded-xl border p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{list.name}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <Badge variant="secondary">{list.urls.length.toLocaleString()} URLs</Badge>
                          <Badge variant="outline">{list.sourceFileName ?? 'pasted links'}</Badge>
                          <span className="text-xs text-muted-foreground">{new Date(list.createdAt).toLocaleDateString()}</span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {list.topics.map((topic) => <Badge key={topic} variant="outline" className="text-xs">{topic}</Badge>)}
                          {list.topics.length === 0 && <span className="text-xs text-muted-foreground">Automatic page tagging</span>}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Button size="sm" onClick={() => void indexList(list)} disabled={!ready || !!progress} className="gap-1.5">
                          {progress ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Rocket className="h-3.5 w-3.5" />}
                          Index now
                        </Button>
                        <Button size="icon" variant="ghost" aria-label={'Delete ' + list.name} onClick={() => void removeList(list)}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    </div>
                    {progress && (
                      <div className="space-y-1">
                        <Progress value={progress.total > 0 ? Math.round(progress.done / progress.total * 100) : 0} className="h-1.5" />
                        <p className="text-xs text-muted-foreground">Queueing {progress.done.toLocaleString()} / {progress.total.toLocaleString()} URLs…</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {status && <StatusLine status={status} />}
          {status?.kind === 'success' && !isRunning && /Start Crawling/.test(status.message) && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3">
              <p className="text-sm">Your import is queued and ready for the crawl worker.</p>
              <Button size="sm" onClick={onStart}><Rocket className="mr-1.5 h-3.5 w-3.5" /> Start Crawling</Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
