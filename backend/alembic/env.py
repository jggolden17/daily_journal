from logging.config import fileConfig
import os
import sys
from pathlib import Path

from sqlalchemy import engine_from_config
from sqlalchemy import pool

from alembic import context

# Add the src directory to the path so we can import our models
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))

# Import database configuration and models
from api import DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME  # type: ignore
from api.db.models.base import Base  # type: ignore

# Import all models so Alembic can detect them
from api.db.models.core import users  # type: ignore  # noqa: F401
from api.db.models.journal import entries, metrics, threads  # type: ignore  # noqa: F401
from api.db.models.reflections import reflections, metrics as reflection_metrics  # type: ignore  # noqa: F401
from api.db.models.issues import issues  # type: ignore  # noqa: F401
from api.db.models.prompts import prompts  # type: ignore  # noqa: F401
from api.db.models.notifications import notifications  # type: ignore  # noqa: F401

# this is the Alembic Config object, which provides
# access to the values within the .ini file in use.
config = context.config

# Interpret the config file for Python logging.
# This line sets up loggers basically.
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# Build database URL from environment variables
# Alembic uses sync connections, so we use psycopg2 instead of asyncpg
DATABASE_URL_DEFAULT = (
    f"postgresql://{DB_USER}:{DB_PASSWORD}@{DB_HOST}:{DB_PORT}/{DB_NAME}"
)
USE_SSL = os.environ.get("USE_SSL", "false")
if USE_SSL.lower() == "true":
    DATABASE_URL_DEFAULT += "?sslmode=require&channel_binding=require"
if not os.environ.get("DATABASE_URL"):
    print(
        f"Alembic connecting to db using: {DATABASE_URL_DEFAULT.replace(DB_PASSWORD, '********')}"
    )
DATABASE_URL = os.environ.get("DATABASE_URL", DATABASE_URL_DEFAULT)

# Override sqlalchemy.url if not set in alembic.ini
if config.get_main_option("sqlalchemy.url") == "driver://user:pass@localhost/dbname":
    config.set_main_option("sqlalchemy.url", DATABASE_URL)

# add your model's MetaData object here
# for 'autogenerate' support
target_metadata = Base.metadata

# other values from the config, defined by the needs of env.py,
# can be acquired:
# my_important_option = config.get_main_option("my_important_option")
# ... etc.


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode.

    This configures the context with just a URL
    and not an Engine, though an Engine is acceptable
    here as well.  By skipping the Engine creation
    we don't even need a DBAPI to be available.

    Calls to context.execute() here emit the given string to the
    script output.

    """
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
        include_schemas=True,
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Run migrations in 'online' mode.

    In this scenario we need to create an Engine
    and associate a connection with the context.

    """
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    with connectable.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            compare_type=True,
            compare_server_default=True,
            include_schemas=True,
        )

        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
