import { getInverse, PREDICATES, type PredicateSlug, type RecordType } from '@hozo';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  MergeIcon,
  PlusIcon,
  ShapesIcon,
  TrashIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, type ElementType } from 'react';
import { useTRPC } from '@/app/trpc';
import { Spinner } from '@/components/spinner';
import { ToggleGroup } from '@/components/toggle-group';
import { Tooltip } from '@/components/tooltip';
import { useDeleteLinks, type LinkEndpoints } from '@/lib/hooks/link-mutations';
import { useMergeRecords } from '@/lib/hooks/record-mutations';
import { useRecord, useRecordLinks } from '@/lib/hooks/record-queries';
import { useKeyboardShortcut } from '@/lib/keyboard-shortcuts/use-keyboard-shortcut';
import { EMBEDDING_RECORD_FIELDS } from '@/shared/lib/embedding';
import type { DbId } from '@/shared/types/api';
import { css } from '@/styled-system/css';
import { styled } from '@/styled-system/jsx';
import { PREDICATE_TYPE_ORDER } from './predicate-order';
import { RecordLink } from './record-link';
import { RelationshipSelector } from './record-lookup';
import { recordTypeIcons } from './type-icons';

interface Relation extends LinkEndpoints {
  predicate: PredicateSlug;
  recordUpdatedAt: number;
}

const isContainment = (link: Relation) => PREDICATES[link.predicate].type === 'containment';

/** By predicate type priority, then most recently updated first. */
const compareRelations = (a: Relation, b: Relation) =>
  PREDICATE_TYPE_ORDER.indexOf(PREDICATES[a.predicate].type) -
    PREDICATE_TYPE_ORDER.indexOf(PREDICATES[b.predicate].type) ||
  b.recordUpdatedAt - a.recordUpdatedAt;

const RelationRow = ({ link, incoming }: { link: Relation; incoming: boolean }) => {
  const mergeRecordsMutation = useMergeRecords();
  const deleteLinks = useDeleteLinks();
  const recordId = incoming ? link.targetId : link.sourceId;
  const relatedId = incoming ? link.sourceId : link.targetId;
  const predicate = incoming ? getInverse(link.predicate) : PREDICATES[link.predicate];

  return (
    <styled.li css={{ display: 'flex', alignItems: 'center', gap: '2' }}>
      <RelationshipSelector.Root
        sourceId={recordId}
        initialTargetId={relatedId}
        incoming={incoming}
        link={link}
        buildActions={() => [
          {
            key: 'merge-records',
            label: (
              <>
                <MergeIcon /> Merge
              </>
            ),
            onSelect: () =>
              mergeRecordsMutation.mutate({ sourceId: recordId, targetId: relatedId }),
          },
          {
            key: 'delete-link',
            label: (
              <>
                <TrashIcon /> Delete
              </>
            ),
            onSelect: () => void deleteLinks([link]),
          },
        ]}
      >
        <RelationshipSelector.Trigger css={{ width: '28' }}>
          {predicate.name}
        </RelationshipSelector.Trigger>
        <RelationshipSelector.Content />
      </RelationshipSelector.Root>
      <RecordLink
        id={relatedId}
        linkOptions={{ to: '/records/$recordId', params: { recordId: relatedId } }}
      />
    </styled.li>
  );
};

interface RelationGroupProps {
  label: string;
  icon: ElementType;
  links: Relation[];
  incoming?: boolean;
}

const RelationGroup = ({ label, icon: Icon, links, incoming = false }: RelationGroupProps) => {
  if (links.length === 0) return null;
  return (
    <>
      <styled.h4
        data-incoming={incoming || undefined}
        css={{
          marginBlockEnd: '2',
          display: 'flex',
          alignItems: 'center',
          gap: '2',
          fontFamily: 'mono',
          textStyle: 'sm',
          fontWeight: 'semibold',
          color: 'secondary',
          textTransform: 'uppercase',
          _childIcon: { boxSize: '4', color: 'muted' },
          '&[data-incoming]': { color: 'muted' },
          '&:not(:first-of-type)': { marginBlockStart: '3' },
        }}
      >
        <Icon /> {label}
      </styled.h4>
      <styled.ul css={{ display: 'flex', flexDirection: 'column', gap: '2', textStyle: 'xs' }}>
        {links.toSorted(compareRelations).map((link) => (
          <RelationRow
            key={`${link.sourceId}-${link.targetId}-${link.predicate}`}
            link={link}
            incoming={incoming}
          />
        ))}
      </styled.ul>
    </>
  );
};

export const RelationsList = ({ id }: { id: DbId }) => {
  const { data: recordLinks } = useRecordLinks(id);
  const mergeRecordsMutation = useMergeRecords();
  const addRelationshipButtonRef = useRef<HTMLButtonElement | null>(null);

  // Keyboard shortcut to add a link to the current record
  useKeyboardShortcut('mod+shift+k', () => addRelationshipButtonRef.current?.click(), {
    description: 'Add link to record',
    category: 'Records',
    allowInInput: true,
  });

  const parentLinks = recordLinks?.outgoingLinks.filter(isContainment) ?? [];
  const outgoingLinks = recordLinks?.outgoingLinks.filter((link) => !isContainment(link)) ?? [];
  const incomingLinks = recordLinks?.incomingLinks.filter((link) => !isContainment(link)) ?? [];

  return (
    <section>
      <styled.header
        css={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          overflow: 'hidden',
        }}
      >
        <styled.h3 css={{ marginBlockEnd: '2' }}>
          Relations{' '}
          <styled.span css={{ textStyle: 'sm', color: 'secondary' }}>
            ({parentLinks.length + outgoingLinks.length + incomingLinks.length})
          </styled.span>
        </styled.h3>
        <RelationshipSelector.Root
          sourceId={id}
          buildActions={({ sourceId, targetId }) => {
            return [
              {
                key: 'merge-records',
                label: (
                  <>
                    <MergeIcon /> Merge
                  </>
                ),
                onSelect: () => {
                  mergeRecordsMutation.mutate({
                    sourceId,
                    targetId,
                  });
                },
              },
            ];
          }}
        >
          <RelationshipSelector.Trigger
            ref={addRelationshipButtonRef}
            variant="soft"
            css={{
              height: '[1.5lh]',
            }}
          >
            <PlusIcon /> Add
          </RelationshipSelector.Trigger>
          <RelationshipSelector.Content />
        </RelationshipSelector.Root>
      </styled.header>
      <RelationGroup label="Parents" icon={ArrowUpIcon} links={parentLinks} />
      <RelationGroup label="Outgoing" icon={ArrowRightIcon} links={outgoingLinks} />
      <RelationGroup label="Incoming" icon={ArrowLeftIcon} links={incomingLinks} incoming />
    </section>
  );
};

/** Type filter for the similar records section. `all` clears the filter. */
type SimilarTypeFilter = RecordType | 'all';

// Order follows `recordTypeOrder` (with `all` first); Alt+<n> selects the nth filter.
const SIMILAR_TYPE_FILTERS: { value: SimilarTypeFilter; label: string; icon: ElementType }[] = [
  { value: 'all', label: 'All types', icon: ShapesIcon },
  { value: 'artifact', label: 'Artifacts', icon: recordTypeIcons.artifact.icon },
  { value: 'concept', label: 'Concepts', icon: recordTypeIcons.concept.icon },
  { value: 'entity', label: 'Entities', icon: recordTypeIcons.entity.icon },
];

/** Registers Alt+<n> to select a similar-records type filter. Renders nothing. */
const SimilarTypeShortcut = ({
  shortcut,
  value,
  label,
  onSelect,
}: {
  shortcut: string;
  value: SimilarTypeFilter;
  label: string;
  onSelect: (value: SimilarTypeFilter) => void;
}) => {
  useKeyboardShortcut(shortcut, () => onSelect(value), {
    description: `Filter similar records: ${label}`,
    category: 'Records',
    allowInInput: true,
  });
  return null;
};

export const SimilarRecords = ({ id }: { id: DbId }) => {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const mergeRecordsMutation = useMergeRecords();
  const [typeFilter, setTypeFilter] = useState<SimilarTypeFilter>('all');

  /* Embeddings regenerate server-side after edits settle; the synced
   * textEmbeddedAt column is nulled while a regeneration is pending and set
   * when the new vector lands. Re-run the similarity search only on landing,
   * so the stale list stays up — marked pending — until fresh results replace
   * it (undefined = row not loaded yet). */
  const { data: syncedRecord } = useRecord(id);
  const embeddedAt = syncedRecord === undefined ? undefined : syncedRecord.textEmbeddedAt;
  const embeddingPending =
    syncedRecord?.textEmbeddedAt === null &&
    EMBEDDING_RECORD_FIELDS.some((field) => syncedRecord[field]);
  const lastSeen = useRef({ id, embeddedAt });
  useEffect(() => {
    const prev = lastSeen.current;
    lastSeen.current = { id, embeddedAt };
    if (
      prev.id === id &&
      prev.embeddedAt !== undefined &&
      embeddedAt !== undefined &&
      embeddedAt !== null &&
      prev.embeddedAt !== embeddedAt
    ) {
      void queryClient.invalidateQueries(trpc.search.byRecordId.queryFilter({ id }));
    }
  }, [id, embeddedAt, queryClient, trpc]);

  // Fetch similar records only if textEmbedding exists. Filtering by type happens in the query
  // so each type returns its own best matches rather than whatever survives the global top-N.
  const { data: similarRecords, isLoading } = useQuery(
    trpc.search.byRecordId.queryOptions(
      {
        id,
        limit: 20,
        type: typeFilter === 'all' ? undefined : typeFilter,
      },
      {
        trpc: {
          context: {
            skipBatch: true,
          },
        },
        // Vector search over embeddings that update asynchronously; link
        // mutations and the textEmbeddedAt watch above invalidate it
        // explicitly where similarity actually changes.
        meta: { invalidation: 'manual' },
      }
    )
  );

  const handleTypeFilterChange = (value: SimilarTypeFilter[]) => {
    setTypeFilter(value[0] ?? 'all');
  };

  return (
    <styled.section css={{ textStyle: 'xs' }}>
      {SIMILAR_TYPE_FILTERS.map((filter, index) => (
        <SimilarTypeShortcut
          key={filter.value}
          shortcut={`alt+${index + 1}`}
          value={filter.value}
          label={filter.label}
          onSelect={setTypeFilter}
        />
      ))}
      <styled.header
        css={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '2',
          marginBlockEnd: '2',
        }}
      >
        <styled.div css={{ display: 'flex', alignItems: 'center', gap: '2' }}>
          <styled.h3>Similar Records</styled.h3>
          {embeddingPending && (
            <Spinner role="status" aria-label="Updating similar records" css={{ color: 'muted' }} />
          )}
        </styled.div>
        <ToggleGroup.Root
          variant="outline"
          size="sm"
          value={[typeFilter]}
          onValueChange={handleTypeFilterChange}
        >
          {SIMILAR_TYPE_FILTERS.map(({ value, label, icon: Icon }) => (
            <Tooltip.Root key={value}>
              <Tooltip.Trigger
                render={
                  <ToggleGroup.Item value={value} aria-label={label}>
                    <Icon />
                  </ToggleGroup.Item>
                }
              />
              <Tooltip.Content>{label}</Tooltip.Content>
            </Tooltip.Root>
          ))}
        </ToggleGroup.Root>
      </styled.header>
      {isLoading ? (
        <Spinner />
      ) : similarRecords && similarRecords.length > 0 ? (
        <ul>
          {similarRecords.map((record) => (
            <styled.li
              key={record.id}
              css={{ marginBlockEnd: '2', display: 'flex', alignItems: 'center', gap: '4' }}
            >
              <RelationshipSelector.Root
                sourceId={id}
                initialTargetId={record.id}
                buildActions={({ sourceId, targetId }) => {
                  return [
                    {
                      key: 'merge-records',
                      label: (
                        <>
                          <MergeIcon /> Merge
                        </>
                      ),
                      onSelect: () => {
                        mergeRecordsMutation.mutate({
                          sourceId,
                          targetId,
                        });
                      },
                    },
                  ];
                }}
              >
                <RelationshipSelector.Trigger
                  css={{
                    height: '[1.5lh]',
                    fontFamily: 'mono',
                    fontSize: 'xs',
                    color: 'secondary',
                  }}
                >
                  {record.similarity === null ? 'url' : `${Math.round(record.similarity * 100)}%`}
                </RelationshipSelector.Trigger>
                <RelationshipSelector.Content side="left" />
              </RelationshipSelector.Root>
              <RecordLink
                id={record.id}
                className={css({ flex: '1' })}
                linkOptions={{
                  to: '/records/$recordId',
                  params: { recordId: record.id },
                }}
              />
            </styled.li>
          ))}
        </ul>
      ) : (
        <p>No similar records found.</p>
      )}
    </styled.section>
  );
};
