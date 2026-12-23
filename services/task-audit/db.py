from contextlib import contextmanager

from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool
from redis import Redis

STREAM = "audit:events"
GROUP = "projectors"


def queue():
    return Redis(host="queue", socket_connect_timeout=2, socket_timeout=3,
                 decode_responses=True)


def pool(size):
    return ConnectionPool(
        min_size=1, max_size=size, timeout=5, open=False,
        kwargs={"row_factory": dict_row, "connect_timeout": 4,
                "options": "-c statement_timeout=8000 -c lock_timeout=4000"},
    )


@contextmanager
def database(size):
    with pool(size) as connections:
        connections.wait(timeout=15)
        yield connections
