-- Task Start Date column for Gantt / Timeline scheduling

alter table public.tasks
    add column if not exists start_date date;
