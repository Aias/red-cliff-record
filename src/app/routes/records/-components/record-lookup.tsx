import {
  canonicalPredicates,
  getInverse,
  PREDICATES,
  type Predicate,
  type PredicateSlug,
} from '@hozo';
import { useQuery as useZeroQuery } from '@rocicorp/zero/react';
import { skipToken, useQuery } from '@tanstack/react-query';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ChevronDownIcon,
  PlusCircleIcon,
  XIcon,
} from 'lucide-react';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useTRPC } from '@/app/trpc';
import { Button, type ButtonProps } from '@/components/button';
import { Command } from '@/components/command';
import { Popover } from '@/components/popover';
import { Spinner } from '@/components/spinner';
import { useUpsertLink } from '@/lib/hooks/link-mutations';
import { useCreateRecord } from '@/lib/hooks/record-mutations';
import type { RecordData } from '@/lib/hooks/record-queries';
import { useDebounce } from '@/lib/hooks/use-debounce';
import type { DbId } from '@/shared/types/api';
import type { LinkUpsertInput } from '@/shared/zero/mutators';
import { queries } from '@/shared/zero/queries';
import { css } from '@/styled-system/css';
import { styled } from '@/styled-system/jsx';
import { ghostInput } from '@/styled-system/recipes';
import type { ComponentProps } from '@/styled-system/types';
import { SearchResultItem } from './search-result-item';
import { RecordTypeIcon } from './type-icons';

/* --------------------------------------------------------------------------
 * Types for extra, runtime‑supplied actions shown after the predicate list.
 * -------------------------------------------------------------------------- */
export interface RelationshipAction {
  /** Stable key for React */
  key: string;
  /** Rendered content – can be any React node (icons, styled spans, etc.) */
  label: ReactNode;
  onSelect(): void;
}

/** Formats with the query in their title: those starting with it first, then the most probable. */
function matchFormats(
  formats: readonly { id: DbId; title: string | null }[],
  query: string,
  probabilities: Record<string, number> = {}
) {
  const titleQuery = query.trim().toLowerCase();
  return formats
    .map(({ id, title }) => ({
      id,
      title,
      position: title?.toLowerCase().indexOf(titleQuery) ?? -1,
      probability: probabilities[id],
    }))
    .filter(({ position }) => position >= 0)
    .sort(
      (a, b) =>
        Number(b.position === 0) - Number(a.position === 0) ||
        (b.probability ?? 0) - (a.probability ?? 0)
    );
}

/* --------------------------------------------------------------------------
 * RecordSearch –– picks a target record by querying the server.
 * Formats are matched by title in the client; all other results come from the server.
 * -------------------------------------------------------------------------- */
/** As many formats as the menu fits above its footer without scrolling. */
const FORMAT_LIMIT = 7;

interface RecordSearchProps {
  onSelect(id: DbId): void;
  /** Lists formats above other records, ranked by how well they describe this record. */
  formatFor?: DbId;
}

export function RecordSearch({ onSelect, formatFor }: RecordSearchProps) {
  const trpc = useTRPC();
  const [query, setQuery] = useState('');
  const createRecordMutation = useCreateRecord();

  const debouncedQuery = useDebounce(query, 200);
  const shouldSearch = debouncedQuery.length >= 1;

  const trigram = useQuery(
    trpc.records.list.queryOptions(
      { searchQuery: debouncedQuery, strategy: 'lexical', limit: 8 },
      { enabled: shouldSearch, trpc: { context: { skipBatch: true } } }
    )
  );
  const vector = useQuery(
    trpc.records.list.queryOptions(
      { searchQuery: debouncedQuery, strategy: 'vector', limit: 8 },
      { enabled: shouldSearch, trpc: { context: { skipBatch: true } } }
    )
  );

  const [formats] = useZeroQuery(formatFor !== undefined && queries.formats());
  const formatProbabilities = useQuery(
    trpc.records.suggestFormats.queryOptions(
      formatFor === undefined ? skipToken : { id: formatFor },
      { staleTime: 5 * 60 * 1000 }
    )
  );
  const formatResults =
    query || formatProbabilities.data
      ? matchFormats(formats ?? [], query, formatProbabilities.data)
          .filter((format) => format.id !== formatFor)
          .slice(0, FORMAT_LIMIT)
      : [];
  const formatIds = new Set(formatResults.map((r) => r.id));
  const trigramResults = (trigram.data?.ids ?? []).filter((r) => !formatIds.has(r.id));
  const trigramIds = new Set(trigramResults.map((r) => r.id));
  const vectorResults = (vector.data?.ids ?? []).filter(
    (r) => !formatIds.has(r.id) && !trigramIds.has(r.id)
  );
  const hasResults =
    formatResults.length > 0 || trigramResults.length > 0 || vectorResults.length > 0;
  const isSearching = trigram.isFetching && !trigram.data;

  return (
    <Command.Root shouldFilter={false} loop css={{ width: 'full' }} defaultValue="">
      <Command.Input
        autoFocus
        value={query}
        onValueChange={setQuery}
        placeholder="Find a record…"
      />
      <Command.List>
        <Command.Item value="-" css={{ display: 'none' }} />

        {!query && formatProbabilities.isLoading && <Command.Loading />}

        {formatResults.length > 0 && (
          <Command.Group heading="Formats">
            {formatResults.map(({ id, probability }) => (
              <Command.Item
                key={id}
                value={String(id)}
                onSelect={() => onSelect(id)}
                css={{ display: 'flex', alignItems: 'center', gap: '2' }}
              >
                <styled.div css={{ flex: '1', minWidth: '0' }}>
                  <SearchResultItem id={id} />
                </styled.div>
                {probability !== undefined && (
                  <styled.span css={{ textStyle: 'xs', color: 'muted', flexShrink: '0' }}>
                    {Math.round(probability * 100)}%
                  </styled.span>
                )}
              </Command.Item>
            ))}
          </Command.Group>
        )}

        {shouldSearch && isSearching && <Command.Loading />}

        {trigramResults.length > 0 && (
          <Command.Group heading="Text Matches">
            {trigramResults.map(({ id }) => (
              <Command.Item key={id} value={String(id)} onSelect={() => onSelect(id)}>
                <SearchResultItem id={id} />
              </Command.Item>
            ))}
          </Command.Group>
        )}

        {vectorResults.length > 0 && (
          <Command.Group heading="Similar">
            {vectorResults.map(({ id }) => (
              <Command.Item key={id} value={String(id)} onSelect={() => onSelect(id)}>
                <SearchResultItem id={id} />
              </Command.Item>
            ))}
          </Command.Group>
        )}

        {vector.isFetching && !vector.data && trigramResults.length > 0 && <Command.Loading />}

        {!isSearching && !hasResults && shouldSearch && (
          <Command.Placeholder>No records found</Command.Placeholder>
        )}

        <Command.Footer>
          <Command.Item
            disabled={query.length === 0 || trigram.isFetching}
            key="create-record"
            onSelect={() => {
              createRecordMutation.mutate(
                { title: query },
                { onSuccess: (newRecord) => onSelect(newRecord.id) }
              );
            }}
          >
            <PlusCircleIcon /> Create New Record
          </Command.Item>
        </Command.Footer>
      </Command.List>
    </Command.Root>
  );
}

/* --------------------------------------------------------------------------
 * FormatSearch –– filters the records that are already used as a format.
 * -------------------------------------------------------------------------- */
function FormatSearch({ onSelect }: { onSelect(id: DbId): void }) {
  const [query, setQuery] = useState('');
  const [formats] = useZeroQuery(queries.formats());

  return (
    <Command.Root shouldFilter={false} loop css={{ width: 'full' }}>
      <Command.Input
        autoFocus
        value={query}
        onValueChange={setQuery}
        placeholder="Find a format…"
      />
      <Command.List>
        <Command.Empty>No formats found</Command.Empty>
        <Command.Group>
          {matchFormats(formats, query).map(({ id, title }) => (
            <Command.Item key={id} value={String(id)} onSelect={() => onSelect(id)}>
              {title}
            </Command.Item>
          ))}
        </Command.Group>
      </Command.List>
    </Command.Root>
  );
}

/* --------------------------------------------------------------------------
 * FormatPicker –– a popover button that picks or clears a format. With a
 * `recordId` it can pick any record; without one, only formats in use.
 * -------------------------------------------------------------------------- */
const GhostTrigger = styled('button', ghostInput);

interface FormatPickerProps {
  recordId?: DbId;
  id?: string;
  variant?: 'outline' | 'ghost';
  value: DbId | null;
  label: ReactNode;
  onSelect(id: DbId): void;
  onClear(): void;
  placeholder?: string;
  disabled?: boolean;
  size?: ButtonProps['size'];
}

export function FormatPicker({
  recordId,
  id,
  variant = 'outline',
  value,
  label,
  onSelect,
  onClear,
  placeholder = 'None',
  disabled,
  size = 'default',
}: FormatPickerProps) {
  const [open, setOpen] = useState(false);

  const handleSelect = (selectedId: DbId) => {
    onSelect(selectedId);
    setOpen(false);
  };

  const handleClear = () => {
    onClear();
    setOpen(false);
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        id={id}
        render={
          variant === 'ghost' ? (
            <GhostTrigger
              type="button"
              disabled={disabled}
              data-placeholder={value === null || undefined}
              css={{
                truncate: true,
                textAlign: 'start',
                cursor: 'pointer',
                color: 'display',
                '&[data-placeholder]': { color: 'muted' },
              }}
            >
              {value === null ? placeholder : label}
            </GhostTrigger>
          ) : (
            <Button
              variant="outline"
              size={size}
              disabled={disabled}
              css={{
                width: 'full',
                justifyContent: 'space-between',
                _childIcon: { boxSize: '4', opacity: '50%' },
              }}
            >
              <styled.span
                data-placeholder={value === null || undefined}
                css={{
                  flex: '1',
                  truncate: true,
                  textAlign: 'start',
                  '&[data-placeholder]': { color: 'secondary' },
                }}
              >
                {value === null ? placeholder : label}
              </styled.span>
              <ChevronDownIcon />
            </Button>
          )
        }
      />
      <Popover.Content side="bottom" align="start" css={{ width: '80', padding: '0' }}>
        {value !== null && variant === 'outline' && (
          <styled.div
            css={{
              display: 'flex',
              alignItems: 'center',
              gap: '2',
              padding: '2',
              borderBlockEndWidth: '1px',
              borderBlockEndColor: 'divider',
            }}
          >
            <styled.span css={{ flex: '1', truncate: true, textStyle: 'sm' }}>{label}</styled.span>
            <Button variant="ghost" size="icon-sm" aria-label="Clear" onClick={handleClear}>
              <XIcon />
            </Button>
          </styled.div>
        )}
        {recordId === undefined ? (
          <FormatSearch onSelect={handleSelect} />
        ) : (
          <RecordSearch onSelect={handleSelect} formatFor={recordId} />
        )}
      </Popover.Content>
    </Popover.Root>
  );
}

/* --------------------------------------------------------------------------
 * PredicateCombobox –– chooses a predicate (relation type) and shows
 * extra runtime actions (delete link, merge, open record, …).
 * -------------------------------------------------------------------------- */
interface PredicateComboboxProps {
  predicates: Predicate[];
  onPredicateSelect(slug: PredicateSlug): void;
  actions?: RelationshipAction[];
  includeNonCanonical?: boolean;
}

function PredicateCombobox({
  predicates,
  onPredicateSelect,
  actions = [],
  includeNonCanonical = false,
}: PredicateComboboxProps) {
  return (
    <Command.Root css={{ width: 'full' }} defaultValue="">
      <Command.Input autoFocus placeholder="Select relation type…" />
      <Command.List>
        <Command.Item value="-" css={{ display: 'none' }} />
        <Command.Group heading="Predicates">
          {predicates
            .filter((p) => includeNonCanonical || p.canonical)
            .map((p) => (
              <Command.Item
                css={{ display: 'flex', gap: '2', textTransform: 'capitalize' }}
                key={p.slug}
                onSelect={() => onPredicateSelect(p.slug as PredicateSlug)}
              >
                <styled.span css={{ fontWeight: 'medium' }}>{p.name}</styled.span>
                <styled.span css={{ color: 'muted' }}>{p.type}</styled.span>
              </Command.Item>
            ))}
        </Command.Group>

        <Command.Empty>No matching relations</Command.Empty>

        {actions.length > 0 && (
          <Command.Footer>
            {actions.map((a) => (
              <Command.Item key={a.key} onSelect={a.onSelect}>
                {a.label}
              </Command.Item>
            ))}
          </Command.Footer>
        )}
      </Command.List>
    </Command.Root>
  );
}

/** The minimal link shape the selector needs to edit an existing relation. */
export interface RelationshipLink {
  id: number;
  targetId: DbId;
  predicate: PredicateSlug;
}

interface RelationshipSelectorRootProps {
  children: ReactNode;
  sourceId: number;
  initialTargetId?: number;
  link?: RelationshipLink | null;
  onComplete?: (sourceId: number, targetId: number, predicate: PredicateSlug) => void;
  buildActions?: (ctx: {
    sourceId: number;
    targetId: number;
    link: RelationshipLink | null;
  }) => RelationshipAction[];
  incoming?: boolean;
}

type RelationshipSelectorTriggerProps = ButtonProps & {
  children?: ReactNode;
};

type RelationshipSelectorContextValue = {
  actions: RelationshipAction[];
  altPressed: boolean;
  currentPredicateName?: string;
  displayPredicates: Predicate[];
  incoming: boolean;
  handlePredicateSelect: (selectedPredicate: PredicateSlug) => void;
  handleRecordSelect: (id: DbId) => void;
  handleTargetClear: () => void;
  targetId: number | null;
  targetRecord?: RecordData;
};

const RelationshipSelectorContext = createContext<RelationshipSelectorContextValue | null>(null);

const defaultRelationshipSelectorTriggerCss = css.raw({
  fontWeight: 'medium',
  textTransform: 'capitalize',
  boxShadow: 'none',
});

function useRelationshipSelectorContext() {
  const context = useContext(RelationshipSelectorContext);
  if (!context) {
    throw new Error(
      'RelationshipSelector compound components must be used within RelationshipSelector.Root.'
    );
  }
  return context;
}

function RelationshipSelectorRoot({
  children,
  sourceId,
  initialTargetId,
  link = null,
  incoming = false,
  onComplete,
  buildActions,
}: RelationshipSelectorRootProps) {
  const initialTarget = initialTargetId ?? link?.targetId ?? null;
  const [targetId, setTargetId] = useState<number | null>(initialTarget);
  const [predicate, setPredicate] = useState<PredicateSlug | null>(link?.predicate ?? null);
  const [open, setOpen] = useState(false);
  const altRef = useRef(false);
  const [altPressed, setAltPressed] = useState(false);

  const displayPredicates = useMemo(() => {
    if (!incoming) return canonicalPredicates;
    // For incoming links, show inverse predicates
    const list = canonicalPredicates.map((p) => getInverse(p.slug as PredicateSlug));
    // Dedupe by slug
    const map = new Map<string, Predicate>();
    list.forEach((p) => map.set(p.slug, p));
    return Array.from(map.values());
  }, [incoming]);
  const [targetRecord] = useZeroQuery(targetId !== null && queries.record({ id: targetId }));

  // Discard an unsaved choice of target or predicate when the popover closes.
  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) return;
    setTargetId(initialTarget);
    setPredicate(link?.predicate ?? null);
    altRef.current = false;
    setAltPressed(false);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey) {
        altRef.current = true;
        setAltPressed(true);
      }
    };
    const handleKeyUp = () => {
      altRef.current = false;
      setAltPressed(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  const actions = useMemo<RelationshipAction[]>(() => {
    if (!buildActions || targetId === null) return [];
    return buildActions({ sourceId, targetId, link });
  }, [buildActions, sourceId, targetId, link]);

  const upsertLink = useUpsertLink();

  const saveLink = (endpoints: Pick<LinkUpsertInput, 'sourceId' | 'targetId' | 'predicate'>) => {
    void upsertLink({ id: link?.id, ...endpoints }).then((updatedLink) => {
      onComplete?.(updatedLink.sourceId, updatedLink.targetId, updatedLink.predicate);
      handleOpenChange(false);
    });
  };

  const handleTargetClear = () => setTargetId(null);

  const handleRecordSelect = (id: DbId) => {
    if (!link) {
      setTargetId(id);
      return;
    }
    saveLink({
      sourceId: incoming ? id : sourceId,
      targetId: incoming ? sourceId : id,
      predicate: link.predicate,
    });
  };

  const handlePredicateSelect = (selectedPredicate: PredicateSlug) => {
    if (!targetId) return;
    setPredicate(selectedPredicate);
    const swap = altRef.current;
    altRef.current = false;
    setAltPressed(false);
    saveLink({
      sourceId: swap ? targetId : sourceId,
      targetId: swap ? sourceId : targetId,
      predicate: selectedPredicate,
    });
  };

  const currentPredicateName = useMemo(
    () => (predicate ? PREDICATES[predicate]?.name : undefined),
    [predicate]
  );
  const contextValue: RelationshipSelectorContextValue = {
    actions,
    altPressed,
    currentPredicateName,
    displayPredicates,
    incoming,
    handlePredicateSelect,
    handleRecordSelect,
    handleTargetClear,
    targetId,
    targetRecord,
  };

  return (
    <RelationshipSelectorContext.Provider value={contextValue}>
      <Popover.Root open={open} onOpenChange={handleOpenChange}>
        {children}
      </Popover.Root>
    </RelationshipSelectorContext.Provider>
  );
}

function RelationshipSelectorTrigger({
  children,
  css: cssProp,
  size = 'sm',
  variant = 'outline',
  ...props
}: RelationshipSelectorTriggerProps) {
  const { currentPredicateName } = useRelationshipSelectorContext();

  return (
    <Popover.Trigger
      render={
        <Button
          size={size}
          variant={variant}
          {...props}
          css={css.raw(defaultRelationshipSelectorTriggerCss, cssProp)}
        >
          {children ?? currentPredicateName ?? 'Add relationship'}
        </Button>
      }
    />
  );
}

function RelationshipSelectorContent({
  className,
  side = 'left',
  align = 'start',
  collisionPadding = 8,
  ...props
}: ComponentProps<typeof Popover.Content>) {
  const {
    actions,
    altPressed,
    displayPredicates,
    incoming,
    handlePredicateSelect,
    handleRecordSelect,
    handleTargetClear,
    targetId,
    targetRecord,
  } = useRelationshipSelectorContext();

  return (
    <Popover.Content
      data-has-target={targetId ? '' : undefined}
      className={className}
      css={{
        width: '[33vw]',
        maxWidth: '144',
        minWidth: '128',
        padding: '0',
        '&[data-has-target]': { width: '60', minWidth: '60' },
      }}
      side={side}
      align={align}
      collisionPadding={collisionPadding}
      {...props}
    >
      {!targetId && <RecordSearch onSelect={handleRecordSelect} />}
      {targetId && (
        <>
          <styled.div css={{ padding: '1' }}>
            <Button variant="outline" size="sm" onClick={handleTargetClear} css={{ width: 'full' }}>
              {altPressed ? <ArrowLeftIcon /> : <ArrowRightIcon />}
              <styled.span css={{ flex: '1', truncate: true }}>
                {targetRecord ? targetRecord.title || targetRecord.id : <Spinner />}
              </styled.span>
              {targetRecord && <RecordTypeIcon type={targetRecord.type} />}
              <ChevronDownIcon />
            </Button>
          </styled.div>
          <PredicateCombobox
            predicates={displayPredicates}
            includeNonCanonical={incoming}
            onPredicateSelect={handlePredicateSelect}
            actions={actions}
          />
        </>
      )}
    </Popover.Content>
  );
}

export const RelationshipSelector = {
  Root: RelationshipSelectorRoot,
  Trigger: RelationshipSelectorTrigger,
  Content: RelationshipSelectorContent,
};
