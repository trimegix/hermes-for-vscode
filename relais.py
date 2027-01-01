#!/usr/bin/env python3
"""Fait tourner Hermes dans un pseudo-terminal pour l'onglet VS Code.

stdin/stdout : octets du terminal.
fd 3 (entrée) : une ligne JSON {"cols", "rows"} par changement de taille.
fd 4 (sortie) : une ligne JSON {"session"} quand la session en cours change.
"""
import fcntl, json, os, pty, select, signal, struct, sys, termios, time

CLE = b'HERMES_TUI_ACTIVE_SESSION_FILE='


def descendants(pid):
    for tache in os.listdir(f'/proc/{pid}/task'):
        with open(f'/proc/{pid}/task/{tache}/children') as f:
            for enfant in f.read().split():
                yield int(enfant)
                yield from descendants(int(enfant))


def fichier_session(pid):
    """Chemin où Hermes note la session en cours (seule cette variable est lue)."""
    try:
        for p in descendants(pid):
            with open(f'/proc/{p}/environ', 'rb') as f:
                for var in f.read().split(b'\0'):
                    if var.startswith(CLE):
                        return os.fsdecode(var[len(CLE):])
    except (OSError, ValueError):
        pass
    return None


def ecrire(fd, data):
    while data:
        data = data[os.write(fd, data):]


def main(cmd):
    pid, maitre = pty.fork()
    if pid == 0:
        for fd in (3, 4):
            try:
                os.close(fd)
            except OSError:
                pass
        os.execvp(cmd[0], cmd)
    os.set_inheritable(3, False)

    def raccroche(*_):
        raise SystemExit
    for s in (signal.SIGTERM, signal.SIGHUP, signal.SIGINT):
        signal.signal(s, raccroche)

    sources, tampon, chemin, session, prochain = [maitre, 0, 3], b'', None, None, 0
    try:
        while True:
            prets, _, _ = select.select(sources, [], [], 1)
            if maitre in prets:
                try:
                    bloc = os.read(maitre, 65536)
                except OSError:
                    bloc = b''
                if not bloc:
                    break
                ecrire(1, bloc)
            if 0 in prets:
                saisie = os.read(0, 65536)
                if not saisie:  # onglet fermé ou VS Code arrêté
                    raise SystemExit
                ecrire(maitre, saisie)
            if 3 in prets:
                bloc = os.read(3, 4096)
                if not bloc:
                    sources.remove(3)
                *lignes, tampon = (tampon + bloc).split(b'\n')
                for ligne in lignes:
                    t = json.loads(ligne)
                    fcntl.ioctl(maitre, termios.TIOCSWINSZ,
                                struct.pack('HHHH', t['rows'], t['cols'], 0, 0))
            if time.monotonic() >= prochain:
                prochain = time.monotonic() + 1
                chemin = chemin or fichier_session(pid)
                try:
                    with open(chemin or '') as f:
                        vu = json.load(f).get('session_id')
                except (OSError, ValueError):
                    vu = None
                if vu and vu != session:
                    session = vu
                    ecrire(4, json.dumps({'session': vu}).encode() + b'\n')
        return os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1])
    except (SystemExit, BrokenPipeError):
        for s in (signal.SIGHUP, signal.SIGTERM, signal.SIGKILL):
            try:
                os.kill(pid, s)
            except ProcessLookupError:
                break
            for _ in range(30):
                if os.waitpid(pid, os.WNOHANG)[0]:
                    return 0
                # Vider la sortie, sinon Hermes peut rester bloqué en écrivant.
                if select.select([maitre], [], [], 0.1)[0]:
                    try:
                        os.read(maitre, 65536)
                    except OSError:
                        time.sleep(0.1)
        return 0


if __name__ == '__main__':
    code = main(sys.argv[1:])
    sys.exit(code if code >= 0 else 128 - code)
