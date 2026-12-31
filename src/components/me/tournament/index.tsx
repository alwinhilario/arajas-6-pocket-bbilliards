"use client";

import React from "react";
import dayjs from "dayjs";
import { MdEdit, MdEmojiEvents, MdExpandMore, MdPersonAdd, MdRefresh, MdShuffle } from "react-icons/md";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import storage, { onStorageChange, updateStorageItem } from "@/lib/localforage";
import { HiOutlineSwitchHorizontal } from "react-icons/hi";
import { HiMiniTrophy } from "react-icons/hi2";

const STORAGE_KEY = "tournament";
const AUDIT_STORAGE_KEY = "tournament-audits";
/** Player counts that fill a whole bracket: 4 x 4, 8 x 8 or 16 x 16. Others ask before saving. */
const LIST_SIZES = [8, 16, 32];
const ROW_HEIGHT = 36;
const getRoundName = (matchCount: number) =>
  ({ 4: "Quarterfinals", 2: "Semifinals", 1: "Final" })[matchCount] || `Round of ${matchCount * 2}`;

type TournamentPlayer = {
  id: string;
  name: string;
  serye: string;
};

type TournamentMatch = {
  players: [string | null, string | null];
  winnerId: string | null;
  started?: boolean;
};

type TournamentState = {
  players: TournamentPlayer[];
  rounds: TournamentMatch[][];
};

type TournamentAudit = {
  id: string;
  completedAt: string;
  champion: TournamentPlayer;
  players: TournamentPlayer[];
  rounds: TournamentMatch[][];
  missing: string[];
  duplicates: { serye: string; players: string[] }[];
};

const EMPTY_TOURNAMENT: TournamentState = { players: [], rounds: [] };

const makeId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

const shuffle = <T,>(items: T[]) => {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [result[index], result[randomIndex]] = [result[randomIndex], result[index]];
  }
  return result;
};

/** The smallest bracket that fits: 8 players make 4 x 4, 16 make 8 x 8, 32 make 16 x 16. */
const getBracketSize = (playerCount: number) => {
  let size = 2;
  while (size < playerCount) size *= 2;
  return size;
};

const describeBracket = (size: number) => `${size / 2} x ${size / 2}`;

/** The order matches are filled in, so players are spread evenly over both sides. */
const getMatchOrder = (matchCount: number) => {
  // [0, 2, 1, 3] for four matches: the list alternates between the two sides.
  return Array.from({ length: matchCount }, (_, index) => {
    let reversed = 0;
    for (let bit = 1, rest = index; bit < matchCount; bit *= 2, rest = Math.floor(rest / 2)) {
      reversed = reversed * 2 + (rest % 2);
    }
    return reversed;
  });
};

const drawFirstRound = (players: TournamentPlayer[]): TournamentMatch[] => {
  const ids = shuffle(players.map((player) => player.id));
  const matchCount = getBracketSize(ids.length) / 2;
  const matches: TournamentMatch[] = Array.from({ length: matchCount }, () => ({
    players: [null, null],
    winnerId: null,
    started: false,
  }));
  // One player per match first, then the second seats, so nobody without an opponent faces another bye.
  const order = getMatchOrder(matchCount);
  ids.forEach((id, index) => {
    matches[order[index % matchCount]].players[index < matchCount ? 0 : 1] = id;
  });
  return matches;
};

const isEmptyRound = (round: TournamentMatch[]) =>
  round.every((match) => match.players.every((playerId) => !playerId));

const getMatchWinner = (
  players: [string | null, string | null],
  savedWinner: string | null,
  autoAdvance: boolean,
) => {
  const entrants = players.filter((playerId): playerId is string => playerId !== null);
  if (autoAdvance && entrants.length === 1) return entrants[0];
  return entrants.length === 2 && savedWinner !== null && entrants.includes(savedWinner) ? savedWinner : null;
};

const sameMatchPlayers = (
  previous: [string | null, string | null] | undefined,
  next: [string | null, string | null],
) => {
  if (!previous) return false;
  const previousIds = previous.filter(Boolean).slice().sort().join(",");
  const nextIds = next.filter(Boolean).slice().sort().join(",");
  return next.filter(Boolean).length === 2 && previousIds === nextIds;
};

const isMatchStarted = (saved: TournamentMatch | undefined, players: [string | null, string | null]) =>
  sameMatchPlayers(saved?.players, players) && Boolean(saved?.started);

const buildRounds = (players: TournamentPlayer[], allRounds: TournamentMatch[][]): TournamentMatch[][] => {
  // Small draws used to be saved with an empty round of 16 in front.
  const firstRoundIndex = allRounds.findIndex((round) => !isEmptyRound(round));
  if (firstRoundIndex < 0 || players.length === 0) return [];

  const savedRounds = allRounds.slice(firstRoundIndex);
  const playerIds = new Set(players.map((player) => player.id));
  const rounds: TournamentMatch[][] = [];
  let matches = savedRounds[0].map((match): TournamentMatch => {
    const matchPlayers = match.players.map((id) => (id && playerIds.has(id) ? id : null)) as [
      string | null,
      string | null,
    ];
    return {
      players: matchPlayers,
      winnerId: getMatchWinner(matchPlayers, match.winnerId, true),
      started: isMatchStarted(match, matchPlayers),
    };
  });
  // Whether anyone can still come out of each match. A player facing an empty branch gets a bye.
  let hasEntrants = matches.map((match) => match.players.some(Boolean));

  rounds.push(matches);
  while (matches.length > 1) {
    const previous = matches;
    const previousHasEntrants = hasEntrants;
    const savedRound = savedRounds[rounds.length];
    matches = Array.from({ length: previous.length / 2 }, (_, index): TournamentMatch => {
      const matchPlayers: [string | null, string | null] = [
        previous[index * 2].winnerId,
        previous[index * 2 + 1].winnerId,
      ];
      const saved = savedRound?.[index];
      // A saved result only counts while the same two players are still facing each other.
      const savedWinner = sameMatchPlayers(saved?.players, matchPlayers) ? saved?.winnerId || null : null;
      const hasBye = previousHasEntrants[index * 2] !== previousHasEntrants[index * 2 + 1];
      return {
        players: matchPlayers,
        winnerId: getMatchWinner(matchPlayers, savedWinner, hasBye),
        started: isMatchStarted(saved, matchPlayers),
      };
    });
    hasEntrants = matches.map(
      (_, index) => previousHasEntrants[index * 2] || previousHasEntrants[index * 2 + 1],
    );
    rounds.push(matches);
  }

  return rounds;
};

const refreshRounds = (tournament: TournamentState): TournamentState => ({
  ...tournament,
  rounds: buildRounds(tournament.players, tournament.rounds),
});

const playerToLine = (player: TournamentPlayer) => `${player.name} ${player.serye}`.trim();

const getPlayerLines = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

/** "alwin 5.0" is the name "alwin" with serye "5.0". A line without a number is only a name. */
const parsePlayerLine = (line: string) => {
  const match = line.match(/^(.*?)[\s,]+(\d+(?:\.\d+)?)$/);
  return match ? { name: match[1], serye: match[2] } : { name: line, serye: "" };
};

/**
 * Turns the typed list into players. Lines are matched to the current players (same line, then same
 * name, then whoever is left, in order) so a corrected line keeps its place in the bracket.
 */
const listToPlayers = (text: string, current: TournamentPlayer[]): TournamentPlayer[] => {
  const lines = getPlayerLines(text);
  const unused = [...current];
  const result: (TournamentPlayer | null)[] = lines.map(() => null);
  const matchLines = (
    isMatch: (line: string, player: TournamentPlayer) => boolean,
    toPlayer: (line: string, player: TournamentPlayer) => TournamentPlayer,
  ) =>
    lines.forEach((line, index) => {
      if (result[index]) return;
      const found = unused.findIndex((player) => isMatch(line, player));
      if (found >= 0) result[index] = toPlayer(line, unused.splice(found, 1)[0]);
    });
  const withLine = (line: string, player: TournamentPlayer) => ({ ...player, ...parsePlayerLine(line) });

  matchLines(
    (line, player) => playerToLine(player) === line,
    (_, player) => player,
  );
  matchLines(
    (line, player) => parsePlayerLine(line).name.toLowerCase() === player.name.toLowerCase(),
    withLine,
  );
  matchLines(() => true, withLine);
  return lines.map((line, index) => result[index] || { id: makeId(), ...parsePlayerLine(line) });
};

/** One saved tournament: a short row that opens to show the results. */
function AuditItem({ audit }: { audit: TournamentAudit }) {
  const playerById = new Map(audit.players.map((player) => [player.id, player]));
  const finalMatch = audit.rounds.at(-1)?.[0];
  const runnerUp = playerById.get(finalMatch?.players.find((id) => id && id !== finalMatch.winnerId) || "");
  // Byes are left out: only matches that were really played.
  const rounds = audit.rounds
    .map((round) => ({
      name: getRoundName(round.length),
      matches: round.filter((match) => match.players.every(Boolean)),
    }))
    .filter((round) => round.matches.length > 0);

  return (
    <details className='group'>
      <summary className='flex cursor-pointer list-none items-center gap-3 px-3 py-3 [&::-webkit-details-marker]:hidden'>
        <MdEmojiEvents aria-hidden='true' className='size-6 shrink-0 text-amber-500' />
        <div className='min-w-0 flex-1'>
          <div className='truncate text-base font-bold capitalize'>
            {audit.champion.name}{" "}
            <span className='font-normal text-muted-foreground'>{audit.champion.serye}</span>
          </div>
          <div className='truncate text-sm text-muted-foreground'>
            {runnerUp && (
              <>
                2nd: <span className='capitalize'>{runnerUp.name}</span> ·{" "}
              </>
            )}
            {audit.players.length} players
          </div>
        </div>
        <time className='shrink-0 text-sm text-muted-foreground' dateTime={audit.completedAt}>
          {dayjs(audit.completedAt).format("MMM D, YYYY h:mm A")}
        </time>
        <MdExpandMore
          aria-hidden='true'
          className='size-6 shrink-0 text-muted-foreground group-open:rotate-180'
        />
      </summary>

      <div className='space-y-4 border-t bg-gray-50 p-3'>
        <div className='grid gap-4 sm:grid-cols-2 lg:grid-cols-5'>
          {rounds.map((round) => (
            <div key={round.name} className='space-y-2'>
              <h4 className='font-bold'>{round.name}</h4>
              {round.matches.map((match, index) => (
                <div key={index} className='divide-y rounded border bg-white'>
                  {match.players.map((playerId) => {
                    const isWinner = playerId === match.winnerId;
                    return (
                      <div
                        key={playerId}
                        className={`flex items-center justify-between gap-2 px-2 py-1 capitalize ${
                          isWinner ? "font-bold" : "text-muted-foreground"
                        }`}
                      >
                        <span className='truncate'>{playerById.get(playerId || "")?.name}</span>
                        {isWinner && (
                          <span className='rounded bg-green-100 px-1.5 text-xs text-green-700'>Won</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          ))}
        </div>
        <div>
          <h4 className='font-bold'>Players</h4>
          <p className='capitalize'>
            {audit.players
              .map((player) => `${player.name} ${player.serye.trim() || "(no serye)"}`)
              .join(", ")}
          </p>
        </div>
      </div>
    </details>
  );
}

export default function Tournament() {
  const [tournament, setTournament] = React.useState<TournamentState>(EMPTY_TOURNAMENT);
  // The text in the player list modal. null means the modal is closed.
  const [isSavePromptOpen, setIsSavePromptOpen] = React.useState(false);
  // The text stays while the dialogs close, so their wording does not change on the way out.
  const [isListOpen, setIsListOpen] = React.useState(false);
  const [listDraft, setListDraft] = React.useState("");
  const [editingSlot, setEditingSlot] = React.useState<string | null>(null);
  const [slotName, setSlotName] = React.useState("");
  const [tournamentAudits, setTournamentAudits] = React.useState<TournamentAudit[]>([]);
  const [isAuditing, setIsAuditing] = React.useState(false);
  const [auditError, setAuditError] = React.useState("");
  const [isRandomizeDialogOpen, setIsRandomizeDialogOpen] = React.useState(false);
  const [switchingPlayerId, setSwitchingPlayerId] = React.useState<string | null>(null);
  const [switchTargetId, setSwitchTargetId] = React.useState("");
  // The next player list, waiting for a yes because it takes players out of the bracket.
  const [pendingPlayers, setPendingPlayers] = React.useState<TournamentPlayer[] | null>(null);
  const [winnerChange, setWinnerChange] = React.useState<{
    roundIndex: number;
    matchIndex: number;
    playerId: string;
  } | null>(null);

  React.useEffect(() => {
    const loadTournament = async () => {
      const saved = (await storage.getItem<TournamentState>(STORAGE_KEY)) || EMPTY_TOURNAMENT;
      setTournament(refreshRounds(saved));
    };
    const loadAudits = async () => {
      setTournamentAudits((await storage.getItem<TournamentAudit[]>(AUDIT_STORAGE_KEY)) || []);
    };
    void loadTournament();
    void loadAudits();
    return onStorageChange([STORAGE_KEY, AUDIT_STORAGE_KEY], (key, value) => {
      if (key === AUDIT_STORAGE_KEY) {
        if (Array.isArray(value)) setTournamentAudits(value as TournamentAudit[]);
        else void loadAudits();
        return;
      }
      if (value && typeof value === "object" && "players" in value && "rounds" in value) {
        setTournament(refreshRounds(value as TournamentState));
      } else {
        void loadTournament();
      }
    });
  }, []);

  const saveTournament = async (next: TournamentState) => {
    await storage.setItem(STORAGE_KEY, next);
    setTournament(next);
  };

  const updateTournament = async (update: (current: TournamentState) => TournamentState) => {
    const next = await updateStorageItem<TournamentState>(
      STORAGE_KEY,
      (current) => update(refreshRounds(current)),
      EMPTY_TOURNAMENT,
    );
    setTournament(next);
  };

  const lineCount = getPlayerLines(listDraft).length;
  const isFullBracket = lineCount === 0 || LIST_SIZES.includes(lineCount);
  const hasProgress = tournament.rounds.some((round) =>
    round.some((match) => match.players.every(Boolean) && (match.started || match.winnerId)),
  );

  const saveList = () => {
    setIsSavePromptOpen(false);
    setIsListOpen(false);
    setEditingSlot(null);
    void updateTournament((current) => {
      const players = listToPlayers(listDraft, current.players);
      return refreshRounds({ players, rounds: players.length > 1 ? [drawFirstRound(players)] : [] });
    });
  };

  const updatePlayer = (playerId: string, changes: Partial<TournamentPlayer>) => {
    void updateTournament((current) => ({
      ...current,
      players: current.players.map((player) => (player.id === playerId ? { ...player, ...changes } : player)),
    }));
  };

  const applyPlayers = (players: TournamentPlayer[]) =>
    updateTournament((current) => refreshRounds({ players, rounds: current.rounds }));

  const randomizePlayers = async () => {
    await updateTournament((current) =>
      refreshRounds({ players: current.players, rounds: [drawFirstRound(current.players)] }),
    );
  };

  const switchBracketPlayers = async (firstPlayerId: string, secondPlayerId: string) => {
    await updateTournament((current) => {
      const seededRound = current.rounds[0]?.map((match) => ({
        players: [...match.players] as [string | null, string | null],
        winnerId: null,
        started: Boolean(match.started),
      }));
      if (!seededRound) return current;

      const firstPosition = seededRound
        .flatMap((match, matchIndex) =>
          match.players.map((id, playerIndex) => ({ id, matchIndex, playerIndex })),
        )
        .find((position) => position.id === firstPlayerId);
      const secondPosition = seededRound
        .flatMap((match, matchIndex) =>
          match.players.map((id, playerIndex) => ({ id, matchIndex, playerIndex })),
        )
        .find((position) => position.id === secondPlayerId);
      if (!firstPosition || !secondPosition) return current;

      seededRound[firstPosition.matchIndex].players[firstPosition.playerIndex] = secondPlayerId;
      seededRound[secondPosition.matchIndex].players[secondPosition.playerIndex] = firstPlayerId;
      seededRound[firstPosition.matchIndex].started = false;
      seededRound[secondPosition.matchIndex].started = false;

      return { ...current, rounds: buildRounds(current.players, [seededRound]) };
    });
    setSwitchingPlayerId(null);
    setSwitchTargetId("");
  };

  const auditAndRefresh = async () => {
    const winnerId = tournament.rounds.at(-1)?.[0]?.winnerId;
    const champion = tournament.players.find((player) => player.id === winnerId);
    if (!champion || isAuditing) return;

    setIsAuditing(true);
    setAuditError("");
    const seryePlayers = new Map<string, string[]>();
    const missing = tournament.players.filter((player) => !player.serye.trim()).map((player) => player.name);
    tournament.players.forEach((player) => {
      const value = player.serye.trim();
      if (!value) return;
      const normalized = value.toLocaleLowerCase();
      seryePlayers.set(normalized, [...(seryePlayers.get(normalized) || []), player.name]);
    });
    const duplicates = [...seryePlayers.entries()]
      .filter(([, players]) => players.length > 1)
      .map(([seryeValue, players]) => ({ serye: seryeValue, players }));
    const audit: TournamentAudit = {
      id: makeId(),
      completedAt: new Date().toISOString(),
      champion: { ...champion },
      players: tournament.players.map((player) => ({ ...player })),
      rounds: tournament.rounds.map((round) =>
        round.map((match) => ({
          players: [...match.players] as [string | null, string | null],
          winnerId: match.winnerId,
          started: Boolean(match.started),
        })),
      ),
      missing,
      duplicates,
    };
    try {
      const savedAudits = await updateStorageItem<TournamentAudit[]>(
        AUDIT_STORAGE_KEY,
        (current) => [...current, audit],
        [],
      );
      setTournamentAudits(savedAudits);
      await saveTournament(EMPTY_TOURNAMENT);
      setEditingSlot(null);
    } catch (error) {
      setAuditError(error instanceof Error ? error.message : "Could not save the tournament audit.");
    } finally {
      setIsAuditing(false);
    }
  };

  const pickWinner = (roundIndex: number, matchIndex: number, playerId: string) => {
    void updateTournament((current) => {
      const currentRounds = buildRounds(current.players, current.rounds);
      const match = currentRounds[roundIndex]?.[matchIndex];
      if (!match?.players.includes(playerId)) return current;
      currentRounds[roundIndex][matchIndex] = {
        ...match,
        winnerId: match.winnerId === playerId ? null : playerId,
        started: true,
      };
      return { ...current, rounds: buildRounds(current.players, currentRounds) };
    });
  };

  const toggleMatchStarted = (roundIndex: number, matchIndex: number) => {
    const currentRounds = buildRounds(tournament.players, tournament.rounds);
    const match = currentRounds[roundIndex]?.[matchIndex];
    if (!match || match.players.filter(Boolean).length < 2) return;
    currentRounds[roundIndex][matchIndex] = {
      ...match,
      started: !match.started,
    };
    void saveTournament({ ...tournament, rounds: buildRounds(tournament.players, currentRounds) });
  };

  const startEditingSlot = (
    roundIndex: number,
    matchIndex: number,
    playerIndex: number,
    playerId: string | null,
  ) => {
    if (roundIndex > 0 && !playerId) return;
    setEditingSlot(`${roundIndex}-${matchIndex}-${playerIndex}`);
    setSlotName(tournament.players.find((player) => player.id === playerId)?.name || "");
  };

  const saveSlotName = async (
    roundIndex: number,
    matchIndex: number,
    playerIndex: number,
    playerId: string | null,
  ) => {
    const nextName = slotName.trim();
    setEditingSlot(null);
    if (playerId) {
      if (nextName) updatePlayer(playerId, { name: nextName });
      else setPendingPlayers(tournament.players.filter((player) => player.id !== playerId));
      return;
    }
    if (!nextName || roundIndex > 0) return;

    await updateTournament((current) => {
      const seedRound = current.rounds[roundIndex];
      if (!seedRound || seedRound[matchIndex].players[playerIndex]) return current;
      const seatedIds = new Set(seedRound.flatMap((match) => match.players));
      const waiting = current.players.find(
        (player) => !seatedIds.has(player.id) && player.name.toLowerCase() === nextName.toLowerCase(),
      );
      const entrant = waiting || { id: makeId(), name: nextName, serye: "" };
      const rounds = current.rounds.map((round, index) =>
        index !== roundIndex
          ? round
          : round.map((match, position) => {
              if (position !== matchIndex) return match;
              const players = [...match.players] as [string | null, string | null];
              players[playerIndex] = entrant.id;
              return { players, winnerId: null, started: false };
            }),
      );
      return refreshRounds({ players: waiting ? current.players : [...current.players, entrant], rounds });
    });
  };

  const playerById = React.useMemo(
    () => new Map(tournament.players.map((player) => [player.id, player])),
    [tournament.players],
  );
  const seatedIds = new Set(tournament.rounds[0]?.flatMap((match) => match.players));
  const waitingPlayers = tournament.rounds.length
    ? tournament.players.filter((player) => !seatedIds.has(player.id))
    : [];
  const removedPlayers = pendingPlayers
    ? tournament.players.filter((player) => !pendingPlayers.some(({ id }) => id === player.id))
    : [];
  const changingMatch = winnerChange && tournament.rounds[winnerChange.roundIndex]?.[winnerChange.matchIndex];
  const currentWinner = playerById.get(changingMatch?.winnerId || "");
  const nextWinner = playerById.get(winnerChange?.playerId || "");
  const roundCount = tournament.rounds.length;
  const lastRoundIndex = roundCount - 1;
  const firstRoundMatches = tournament.rounds[0]?.length || 0;
  const countPlayers = (matches: TournamentMatch[]) =>
    matches.reduce((total, match) => total + match.players.filter(Boolean).length, 0);
  const leftSideCount = countPlayers(tournament.rounds[0]?.slice(0, firstRoundMatches / 2) || []);
  const rightSideCount = countPlayers(tournament.rounds[0]?.slice(firstRoundMatches / 2) || []);
  const championId = tournament.rounds.at(-1)?.[0]?.winnerId;
  const canArchiveTournament = Boolean(tournament.players.find((player) => player.id === championId));
  const switchingPlayer = tournament.players.find((player) => player.id === switchingPlayerId);
  const switchOptions = (tournament.rounds[0] || [])
    .flatMap((match) => match.players)
    .filter((playerId): playerId is string => Boolean(playerId && playerId !== switchingPlayerId))
    .map((playerId) => playerById.get(playerId))
    .filter((player): player is TournamentPlayer => Boolean(player));

  // Both sides of the bracket meet at the final in the middle column.
  const columnCount = Math.max(1, roundCount * 2 - 1);
  const rowCount = Math.max(4, firstRoundMatches * 2);
  const columnRounds = Array.from({ length: columnCount }, (_, index) =>
    Math.min(index, columnCount - 1 - index),
  );
  const connectorPaths = columnRounds.slice(0, lastRoundIndex).flatMap((roundIndex) => {
    const matchesPerSide = tournament.rounds[roundIndex].length / 2;
    const matchHeight = (rowCount * ROW_HEIGHT) / matchesPerSide;
    const middle = ((roundIndex + 1) * 1000) / columnCount;
    const centerOf = (index: number) => (index + 0.5) * matchHeight;
    const toSides = (path: (x: (offset: number) => number) => string) => [
      path((offset) => middle + offset),
      path((offset) => 1000 - middle - offset),
    ];
    if (matchesPerSide === 1) return toSides((x) => `M ${x(-3)} ${centerOf(0)} H ${x(4)}`);
    return Array.from({ length: matchesPerSide / 2 }, (_, pair) => {
      const top = centerOf(pair * 2);
      const bottom = centerOf(pair * 2 + 1);
      return toSides(
        (x) =>
          `M ${x(-3)} ${top} H ${x(0)} V ${(top + bottom) / 2} H ${x(4)} M ${x(-3)} ${bottom} H ${x(0)} V ${(top + bottom) / 2}`,
      );
    }).flat();
  });

  return (
    <div className='space-y-5'>
      <Dialog
        open={isListOpen}
        // A stray tap outside must not throw away a typed list.
        disablePointerDismissal
        onOpenChange={setIsListOpen}
      >
        <DialogContent className='sm:max-w-md'>
          <DialogHeader>
            <DialogTitle>Add players</DialogTitle>
            <DialogDescription>One player per line: name, then serye.</DialogDescription>
          </DialogHeader>
          <Textarea
            aria-label='Players, one per line'
            placeholder={"alwin 5.0\nomel 4.5\njohn 3.0"}
            className='max-h-[45vh] min-h-60 text-lg leading-relaxed md:text-lg'
            autoCorrect='off'
            autoCapitalize='off'
            spellCheck={false}
            value={listDraft}
            onChange={(event) => setListDraft(event.target.value)}
          />
          <p className='text-sm text-muted-foreground'>
            {lineCount} players
            {lineCount > 1 && ` · ${describeBracket(getBracketSize(lineCount))} bracket`}
          </p>
          <DialogFooter>
            <Button size='xl' variant='outline' onClick={() => setIsListOpen(false)}>
              Cancel
            </Button>
            <Button size='xl' onClick={() => (isFullBracket && !hasProgress ? saveList() : setIsSavePromptOpen(true))}>
              Save and randomize
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isSavePromptOpen} onOpenChange={setIsSavePromptOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {isFullBracket
                ? "Start a new draw?"
                : `You have ${lineCount} ${lineCount === 1 ? "player" : "players"}. Continue?`}
            </DialogTitle>
            <DialogDescription>
              {!isFullBracket && "A full bracket has 8, 16 or 32 players. "}
              {lineCount > 1 &&
                getBracketSize(lineCount) > lineCount &&
                `With ${lineCount}, it will be ${describeBracket(getBracketSize(lineCount))} and ${
                  getBracketSize(lineCount) - lineCount
                } will skip the first round. `}
              {hasProgress && "The current bracket and its results will be cleared."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button size='xl' variant='outline' onClick={() => setIsSavePromptOpen(false)}>
              Go back
            </Button>
            <Button size='xl' onClick={saveList}>
              Continue
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={pendingPlayers !== null} onOpenChange={(open) => !open && setPendingPlayers(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove {removedPlayers.map((player) => player.name).join(", ")}?</DialogTitle>
            <DialogDescription>
              Opponents of removed players move on, and later results that included them are cleared. Other
              matches stay.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='outline' onClick={() => setPendingPlayers(null)}>
              Cancel
            </Button>
            <Button
              variant='destructive'
              onClick={() => {
                if (pendingPlayers) void applyPlayers(pendingPlayers);
                setPendingPlayers(null);
              }}
            >
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(currentWinner)} onOpenChange={(open) => !open && setWinnerChange(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {currentWinner?.id === nextWinner?.id
                ? `Clear ${currentWinner?.name}'s win?`
                : `Change winner to ${nextWinner?.name}?`}
            </DialogTitle>
            <DialogDescription>
              {currentWinner?.name} is the winner now. Later results that depend on this match are cleared.
              Other matches stay.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='outline' onClick={() => setWinnerChange(null)}>
              Cancel
            </Button>
            <Button
              variant='warning'
              onClick={() => {
                if (winnerChange)
                  pickWinner(winnerChange.roundIndex, winnerChange.matchIndex, winnerChange.playerId);
                setWinnerChange(null);
              }}
            >
              {currentWinner?.id === nextWinner?.id ? "Clear win" : "Change winner"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isRandomizeDialogOpen} onOpenChange={setIsRandomizeDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Randomize bracket?</DialogTitle>
            <DialogDescription>
              This will reshuffle the players and clear all current match results. Do you want to continue?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='outline' onClick={() => setIsRandomizeDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant='warning'
              onClick={() => {
                setIsRandomizeDialogOpen(false);
                void randomizePlayers();
              }}
            >
              <MdShuffle /> Randomize
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={switchingPlayerId !== null}
        onOpenChange={(open) => {
          if (!open) {
            setSwitchingPlayerId(null);
            setSwitchTargetId("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Switch bracket players</DialogTitle>
            <DialogDescription>
              Choose which seeded player to swap with {switchingPlayer?.name || "this player"}. Match results
              will be cleared after the draw changes.
            </DialogDescription>
          </DialogHeader>
          <label className='space-y-1'>
            <span className='font-semibold'>Switch with</span>
            <select
              className='h-11 w-full rounded-md border bg-background px-3'
              value={switchTargetId}
              onChange={(event) => setSwitchTargetId(event.target.value)}
            >
              <option value=''>Select a player</option>
              {switchOptions.map((player) => (
                <option key={player.id} value={player.id}>
                  {player.name}
                </option>
              ))}
            </select>
          </label>
          <DialogFooter>
            <Button variant='outline' onClick={() => setSwitchingPlayerId(null)}>
              Cancel
            </Button>
            <Button
              disabled={!switchingPlayerId || !switchTargetId}
              onClick={() => {
                if (switchingPlayerId && switchTargetId) {
                  void switchBracketPlayers(switchingPlayerId, switchTargetId);
                }
              }}
            >
              Switch players
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Card className='space-y-2 p-5'>
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <div>
            <h2 className='flex items-center gap-2 text-lg font-bold'>
              <MdEmojiEvents className='text-amber-500' /> Tournament
            </h2>
            <p className='text-sm text-muted-foreground'>
              {tournament.players.length} players
            </p>
          </div>
          <div className='flex flex-wrap gap-2'>
            <Button
              size='xl'
              variant='outline'
              className='cursor-pointer'
              onClick={() => {
                setListDraft(tournament.players.map(playerToLine).join("\n"));
                setIsListOpen(true);
              }}
            >
              <MdPersonAdd /> Add players
            </Button>
            <Button
              disabled={tournament.players.length < 2}
              onClick={() => setIsRandomizeDialogOpen(true)}
              size='xl'
              variant='warning'
              className='cursor-pointer'
            >
              <MdShuffle /> Randomize bracket
            </Button>
          </div>
        </div>

        {tournament.players.length > 0 && tournament.rounds.length === 0 && (
          <ul className='flex flex-wrap gap-2'>
            {tournament.players.map((player) => (
              <li key={player.id} className='rounded border bg-gray-50 px-3 py-1.5 capitalize'>
                <span className='font-semibold'>{player.name}</span>{" "}
                <span className='text-muted-foreground'>{player.serye}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {tournament.rounds.length > 0 && (
        <Card className='space-y-4 p-5'>
          <div className='flex flex-wrap items-start justify-between gap-3'>
            <div>
              <h3 className='text-lg font-bold'>{describeBracket(firstRoundMatches * 2)} Single Elimination</h3>
              <p className='text-sm text-muted-foreground'>
                Click Start when a match begins so staff can see who is already playing. Click a player slot
                to select a winner. Use the swap icon to change bracket positions or the pencil to edit a
                player name.
              </p>
              <div className='mt-2 flex flex-wrap gap-2 text-xs font-semibold'>
                <span className='rounded-full border bg-gray-50 px-3 py-1'>
                  Left side · {leftSideCount} players
                </span>
                <span className='rounded-full border bg-gray-50 px-3 py-1'>
                  Right side · {rightSideCount} players
                </span>
              </div>
              {waitingPlayers.length > 0 && (
                <p className='mt-2 text-sm font-semibold text-amber-700'>
                  Not in the bracket yet: {waitingPlayers.map((player) => player.name).join(", ")}. Type the name
                  in an empty slot, or randomize again.
                </p>
              )}
            </div>
            <Button
              disabled={!canArchiveTournament || isAuditing}
              onClick={() => void auditAndRefresh()}
              size='xl'
              variant='outline'
              className='cursor-pointer'
            >
              <MdRefresh /> {isAuditing ? "Saving audit..." : "Audit & Refresh"}
            </Button>
            {auditError && (
              <p role='alert' className='w-full text-right text-xs text-red-700'>
                {auditError}
              </p>
            )}
          </div>
          <div className='w-full overflow-x-auto'>
            <div className='w-full' style={{ minWidth: columnCount > 7 ? `${columnCount * 10.4}rem` : undefined }}>
              <div
                className='grid gap-1 text-center text-xs font-bold uppercase text-gray-600'
                style={{ gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))` }}
              >
                {columnRounds.map((roundIndex, column) => (
                  <div
                    key={column}
                    className={
                      roundIndex === lastRoundIndex
                        ? "flex items-center justify-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-1 text-amber-800"
                        : "rounded-xl border bg-gray-100 py-2"
                    }
                  >
                    {roundIndex === lastRoundIndex && <MdEmojiEvents className='h-4 w-4' />}
                    {getRoundName(tournament.rounds[roundIndex].length)}
                  </div>
                ))}
              </div>
              <div
                className='relative mt-2 grid w-full gap-x-1'
                style={{
                  gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))`,
                  gridTemplateRows: `repeat(${rowCount}, ${ROW_HEIGHT}px)`,
                }}
              >
                <svg
                  aria-hidden='true'
                  className='pointer-events-none absolute inset-0 z-0 h-full w-full'
                  viewBox={`0 0 1000 ${rowCount * ROW_HEIGHT}`}
                  preserveAspectRatio='none'
                >
                  <g
                    fill='none'
                    stroke='#cbd5e1'
                    strokeLinecap='round'
                    strokeLinejoin='round'
                    strokeWidth='1'
                  >
                    {connectorPaths.map((path) => (
                      <path key={path} d={path} />
                    ))}
                  </g>
                </svg>
                {tournament.rounds.flatMap((round, roundIndex) =>
                  round.map((match, matchIndex) => {
                    const matchesPerSide = Math.max(1, round.length / 2);
                    const isRightSide = matchIndex >= matchesPerSide;
                    const column = isRightSide ? columnCount - roundIndex : roundIndex + 1;
                    const span = rowCount / matchesPerSide;
                    const isFinal = roundIndex === lastRoundIndex;
                    const bothPlayersReady = match.players.filter(Boolean).length === 2;
                    const isChampion = isFinal && Boolean(match.winnerId);
                    return (
                      <div
                        key={`${roundIndex}-${matchIndex}`}
                        className={`relative z-10 flex min-h-0 w-[92%] justify-self-center flex-col justify-center gap-y-2 ${
                          isFinal
                            ? "h-fit self-center rounded-md  bg-linear-to-b from-amber-50 to-white "
                            : ""
                        } 
                        ${isChampion ? "pb-[1.0625rem]" : ""}`}
                        style={{
                          gridColumn: column,
                          gridRow: `${(matchIndex % matchesPerSide) * span + 1} / span ${span}`,
                        }}
                      >
                        {match.players.map((playerId, playerIndex) => {
                          const player = playerId ? playerById.get(playerId) : null;
                          const isWinner = match.winnerId === playerId && Boolean(playerId);
                          const editKey = `${roundIndex}-${matchIndex}-${playerIndex}`;
                          const isEditing = editingSlot === editKey;
                          const canEdit = roundIndex === 0 || Boolean(playerId);
                          return (
                            <div
                              key={`${editKey}-${playerId || "empty"}`}
                              className={`group/slot relative flex min-h-6 items-center rounded-lg border-2 ${
                                isFinal && isWinner
                                    ? "border-yellow-400 bg-gradient-to-br from-yellow-50 via-amber-50 to-orange-50 shadow-2xl shadow-amber-200/60 ring-2 ring-yellow-300/70"
                                    : isWinner
                                      ? "border-amber-500 bg-amber-50"
                                      : playerId
                                        ? "border-slate-300 bg-white"
                                        : "border-slate-200 bg-slate-50"
                              } ${playerId && match.players.filter(Boolean).length === 2 ? "cursor-pointer" : ""}`}
                              onClick={() => {
                                if (playerId && match.players.filter(Boolean).length === 2) {
                                  if (match.winnerId) setWinnerChange({ roundIndex, matchIndex, playerId });
                                  else pickWinner(roundIndex, matchIndex, playerId);
                                }
                              }}
                            >
                              {isEditing ? (
                                <form
                                  className='flex w-full gap-1 p-1'
                                  onClick={(event) => event.stopPropagation()}
                                  onSubmit={(event) => {
                                    event.preventDefault();
                                    void saveSlotName(roundIndex, matchIndex, playerIndex, playerId);
                                  }}
                                >
                                  <Input
                                    autoFocus
                                    aria-label='Bracket player name'
                                    value={slotName}
                                    onChange={(event) => setSlotName(event.target.value)}
                                    onKeyDown={(event) => {
                                      if (event.key === "Escape") setEditingSlot(null);
                                    }}
                                  />
                                  <Button size='sm' type='submit'>
                                    Save
                                  </Button>
                                </form>
                              ) : (
                                <>
                                  <div
                                    className={`min-w-0 flex-1 px-1.5 text-xs py-2 ${
                                      playerId ? "text-gray-900" : "text-gray-400"
                                    }
                                    
                                    ${player ? "" : "min-h-10 py-3"}
                                    `}
                                  >
                                    <span
                                      className={`block truncate font-bold text-sm capitalize ${isFinal && isWinner ? "text-amber-800 text-base" : ""}`}
                                    >
                                      {player?.name ||
                                        (match.winnerId
                                          ? "No opponent"
                                          : roundIndex === 0
                                            ? ""
                                            : "Winner advances here")}
                                    </span>
                                    {player?.serye && (
                                      <span className='block truncate text-[0.65rem] text-muted-foreground'>
                                        Serye: {player.serye}
                                      </span>
                                    )}
                                    {isWinner && isFinal ? (
                                      <div className='mt-1.5 flex items-center gap-1 rounded-full bg-gradient-to-r from-yellow-400 to-amber-500 px-2 py-0.5 w-fit shadow-sm'>
                                        <HiMiniTrophy className='h-3 w-3 text-white' />
                                        <span className='text-[0.6rem] font-black tracking-widest text-white uppercase'>
                                          Champion
                                        </span>
                                      </div>
                                    ) : isWinner ? (
                                      <span className='text-[0.65rem] font-bold text-amber-700' />
                                    ) : null}
                                  </div>
                                  {canEdit && (
                                    <div className='mr-0.5 flex shrink-0 items-center'>
                                      {playerId && switchOptions.length > 0 && (
                                        <Button
                                          type='button'
                                          size='sm'
                                          variant='ghost'
                                          aria-label={`Switch ${player?.name || "player"} in bracket`}
                                          className='shrink-0'
                                          onClick={(event) => {
                                            event.stopPropagation();
                                            setSwitchingPlayerId(playerId);
                                            setSwitchTargetId("");
                                          }}
                                        >
                                          <HiOutlineSwitchHorizontal className='h-10 w-10' />
                                        </Button>
                                      )}
                                      <Button
                                        type='button'
                                        size='icon-xs'
                                        variant='ghost'
                                        aria-label={`Edit ${player?.name || "bracket slot"}`}
                                        className='shrink-0'
                                        onClick={(event) => {
                                          event.stopPropagation();
                                          startEditingSlot(roundIndex, matchIndex, playerIndex, playerId);
                                        }}
                                      >
                                        <MdEdit />
                                      </Button>
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                          );
                        })}
                        {bothPlayersReady && !isChampion && (
                          <button
                            type='button'
                            aria-pressed={Boolean(match.started)}
                            aria-label={match.started ? `Mark match as not started` : `Start match`}
                            className={`absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rounded-full cursor-pointer border px-3 py-1 text-xs font-medium select-none ${
                              match.started
                                ? "border-green-600 bg-green-600 text-white hover:bg-green-700"
                                : "bg-white border-gray-400 hover:bg-gray-50"
                            }`}
                            onClick={(event) => {
                              event.stopPropagation();
                              toggleMatchStarted(roundIndex, matchIndex);
                            }}
                          >
                            {match.started ? "Started" : "Start"}
                          </button>
                        )}
                      </div>
                    );
                  }),
                )}
              </div>
            </div>
          </div>
        </Card>
      )}
      {tournamentAudits.length > 0 && (
        <Card className='space-y-2 p-5'>
          <h3 className='text-lg font-bold'>Tournament History</h3>
          <ul className='max-h-[40rem] divide-y overflow-y-auto rounded border'>
            {[...tournamentAudits].reverse().map((audit) => (
              <li key={audit.id}>
                <AuditItem audit={audit} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
