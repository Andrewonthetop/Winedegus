# Petit serveur local du musee : comme "python -m http.server", mais interdit au navigateur
# de garder d'anciennes versions des fichiers (sinon les mises a jour n'apparaissent pas).
import http.server, socketserver, os, sys, time, webbrowser

PORT = int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else 8800
os.chdir(os.path.dirname(os.path.abspath(__file__)))


class SansCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, must-revalidate")
        self.send_header("Expires", "0")
        super().end_headers()

    def log_message(self, *args):
        pass


httpd = None
for port in range(PORT, PORT + 20):       # si le port est pris, on essaie le suivant
    try:
        httpd = socketserver.ThreadingTCPServer(("", port), SansCache)
        break
    except OSError:
        continue
if not httpd:
    input("Aucun port libre trouve. Entree pour fermer…")
    sys.exit(1)

url = f"http://localhost:{port}/?v={int(time.time())}"   # adresse unique : jamais d'ancienne version en cache
print("Musee du Vin :", url)
print("Laissez cette fenetre ouverte pendant la visite ; fermez-la pour arreter le musee.")
if "--sans-navigateur" not in sys.argv:
    webbrowser.open(url)
httpd.serve_forever()
