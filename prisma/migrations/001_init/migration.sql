-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('fan', 'admin');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'fan',
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Match" (
    "id" TEXT NOT NULL,
    "teams" JSONB NOT NULL,
    "cycle" INTEGER NOT NULL DEFAULT 1,
    "currentInnings" INTEGER NOT NULL DEFAULT 1,
    "lastSeq" INTEGER NOT NULL DEFAULT 0,
    "nextDue" TIMESTAMPTZ(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'LIVE',

    CONSTRAINT "Match_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Innings" (
    "matchId" TEXT NOT NULL,
    "cycle" INTEGER NOT NULL,
    "number" INTEGER NOT NULL,
    "battingTeam" TEXT NOT NULL,
    "runs" INTEGER NOT NULL DEFAULT 0,
    "wickets" INTEGER NOT NULL DEFAULT 0,
    "extras" INTEGER NOT NULL DEFAULT 0,
    "legal" INTEGER NOT NULL DEFAULT 0,
    "striker" TEXT NOT NULL,
    "partner" TEXT NOT NULL,
    "nextIndex" INTEGER NOT NULL DEFAULT 2,
    "target" INTEGER,
    "freeHit" BOOLEAN NOT NULL DEFAULT false,
    "closed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Innings_pkey" PRIMARY KEY ("matchId","cycle","number")
);

-- CreateTable
CREATE TABLE "Ball" (
    "matchId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "cycle" INTEGER NOT NULL,
    "inningsNo" INTEGER NOT NULL,
    "over" INTEGER NOT NULL,
    "striker" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "bat" INTEGER NOT NULL,
    "extras" INTEGER NOT NULL,
    "wicket" BOOLEAN NOT NULL,
    "legal" BOOLEAN NOT NULL,
    "snapshot" JSONB NOT NULL,
    "after" JSONB NOT NULL,
    "generatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Ball_pkey" PRIMARY KEY ("matchId","seq")
);

-- CreateTable
CREATE TABLE "Prediction" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "matchId" TEXT NOT NULL,
    "cycle" INTEGER NOT NULL,
    "inningsNo" INTEGER NOT NULL,
    "over" INTEGER NOT NULL,
    "bucket" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Prediction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PredictionScore" (
    "predictionId" UUID NOT NULL,
    "actualRuns" INTEGER NOT NULL,
    "points" INTEGER NOT NULL,
    "scoredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PredictionScore_pkey" PRIMARY KEY ("predictionId")
);

-- CreateTable
CREATE TABLE "Standing" (
    "matchId" TEXT NOT NULL,
    "cycle" INTEGER NOT NULL,
    "userId" UUID NOT NULL,
    "points" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Standing_pkey" PRIMARY KEY ("matchId","cycle","userId")
);

-- CreateTable
CREATE TABLE "ChatMessage" (
    "id" BIGSERIAL NOT NULL,
    "matchId" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Commentary" (
    "matchId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "source" TEXT NOT NULL,

    CONSTRAINT "Commentary_pkey" PRIMARY KEY ("matchId","seq")
);

-- CreateTable
CREATE TABLE "MatchEvent" (
    "id" BIGSERIAL NOT NULL,
    "matchId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "availableAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "doneAt" TIMESTAMPTZ(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "MatchEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "Ball_matchId_cycle_inningsNo_over_seq_idx" ON "Ball"("matchId", "cycle", "inningsNo", "over", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "Prediction_matchId_cycle_inningsNo_over_userId_key" ON "Prediction"("matchId", "cycle", "inningsNo", "over", "userId");

-- CreateIndex
CREATE INDEX "Standing_matchId_cycle_points_userId_idx" ON "Standing"("matchId", "cycle", "points" DESC, "userId");

-- CreateIndex
CREATE INDEX "ChatMessage_matchId_id_idx" ON "ChatMessage"("matchId", "id");

-- CreateIndex
CREATE INDEX "MatchEvent_kind_doneAt_availableAt_idx" ON "MatchEvent"("kind", "doneAt", "availableAt");

-- CreateIndex
CREATE UNIQUE INDEX "MatchEvent_matchId_kind_key_key" ON "MatchEvent"("matchId", "kind", "key");

-- AddForeignKey
ALTER TABLE "Innings" ADD CONSTRAINT "Innings_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ball" ADD CONSTRAINT "Ball_matchId_cycle_inningsNo_fkey" FOREIGN KEY ("matchId", "cycle", "inningsNo") REFERENCES "Innings"("matchId", "cycle", "number") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prediction" ADD CONSTRAINT "Prediction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prediction" ADD CONSTRAINT "Prediction_matchId_cycle_inningsNo_fkey" FOREIGN KEY ("matchId", "cycle", "inningsNo") REFERENCES "Innings"("matchId", "cycle", "number") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PredictionScore" ADD CONSTRAINT "PredictionScore_predictionId_fkey" FOREIGN KEY ("predictionId") REFERENCES "Prediction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Standing" ADD CONSTRAINT "Standing_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Standing" ADD CONSTRAINT "Standing_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Commentary" ADD CONSTRAINT "Commentary_matchId_seq_fkey" FOREIGN KEY ("matchId", "seq") REFERENCES "Ball"("matchId", "seq") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchEvent" ADD CONSTRAINT "MatchEvent_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Prediction" ADD CHECK ("bucket" BETWEEN 0 AND 2 AND "over" BETWEEN 1 AND 20);
ALTER TABLE "PredictionScore" ADD CHECK ("points" IN (0,3,10));
ALTER TABLE "Ball" ADD CHECK ("seq" > 0 AND "bat" >= 0 AND "extras" >= 0
  AND "legal" = ("kind" NOT IN ('wide','noBall')));

ALTER TABLE "Innings" ADD CHECK ("number" IN (1,2) AND runs>=0 AND legal BETWEEN 0 AND 120 AND wickets BETWEEN 0 AND 10 AND extras>=0);
