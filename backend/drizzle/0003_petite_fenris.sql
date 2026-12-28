CREATE TABLE "goal_cycles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"goal_id" uuid NOT NULL,
	"title" text NOT NULL,
	"started_at" date NOT NULL,
	"target_date" date,
	"ended_at" timestamp DEFAULT now() NOT NULL,
	"reason" text,
	"steps_snapshot" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"stats_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "goals" ADD COLUMN "start_date" date;--> statement-breakpoint
ALTER TABLE "goals" ADD COLUMN "target_date" date;--> statement-breakpoint
ALTER TABLE "goal_cycles" ADD CONSTRAINT "goal_cycles_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."goals"("id") ON DELETE cascade ON UPDATE no action;