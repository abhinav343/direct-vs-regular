"""Run the SQL models and write the dashboard's JSON files.

    python -m dvr.build

Reads data/processed/schemes.csv and nav_month_end.parquet (made by
dvr.fetch), runs sql/*.sql in name order inside DuckDB, then writes every
export_* table to docs/data/<name>.json.
"""
from __future__ import annotations

import json
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
SQL_DIR = ROOT / "sql"
PROCESSED = ROOT / "data" / "processed"
OUT = ROOT / "docs" / "data"


def connect(db: str = ":memory:") -> duckdb.DuckDBPyConnection:
    return duckdb.connect(db)


def load_raw(con: duckdb.DuckDBPyConnection, processed: Path = PROCESSED) -> None:
    con.execute(
        "create or replace table raw_schemes as "
        "select * from read_csv(?, header=true, all_varchar=false, "
        "types={'scheme_code':'INTEGER','plan':'VARCHAR','option':'VARCHAR'})",
        [str(processed / "schemes.csv")],
    )
    con.execute(
        "create or replace table raw_nav as "
        "select scheme_code::integer as scheme_code, month::date as month, "
        "nav_date::date as nav_date, nav::double as nav from read_parquet(?)",
        [str(processed / "nav_month_end.parquet")],
    )


def run_models(con: duckdb.DuckDBPyConnection, sql_dir: Path = SQL_DIR) -> list[str]:
    ran = []
    for path in sorted(sql_dir.glob("*.sql")):
        try:
            con.execute(path.read_text(encoding="utf-8"))
        except duckdb.Error as exc:
            raise RuntimeError(f"{path.name}: {exc}") from exc
        ran.append(path.name)
    return ran


def export(con: duckdb.DuckDBPyConnection, out: Path = OUT) -> list[Path]:
    out.mkdir(parents=True, exist_ok=True)
    tables = [r[0] for r in con.execute(
        "select table_name from information_schema.tables "
        "where table_name like 'export_%' order by 1").fetchall()]
    written = []
    for t in tables:
        rel = con.execute(f"select * from {t}")
        cols = [d[0] for d in rel.description]
        rows = [dict(zip(cols, r)) for r in rel.fetchall()]
        path = out / f"{t.removeprefix('export_')}.json"
        path.write_text(json.dumps(rows, separators=(",", ":"), default=str), encoding="utf-8")
        written.append(path)
    return written


def main() -> None:
    con = connect()
    load_raw(con)
    for name in run_models(con):
        print("ran", name)
    for row in con.execute("select * from coverage").fetchall():
        print(f"  {row[0]:<38} {row[1]:>6}")
    for p in export(con):
        print("wrote", p.relative_to(ROOT), f"({p.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
