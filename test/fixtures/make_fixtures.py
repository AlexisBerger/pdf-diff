import sys
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
def make(path, pages):
    c = canvas.Canvas(path, pagesize=A4)
    for lines in pages:
        y = 800
        for l in lines:
            c.drawString(60, y, l); y -= 18
        c.showPage()
    c.save()
if sys.argv[1] != "hf":
  make(sys.argv[1], [["Contrat de prestation", "Article 1 - Objet", "Le prestataire fournit le service X.", "Prix : 1 000 EUR HT", "Durée : 12 mois"], ["Article 2 - Résiliation", "Préavis de 30 jours.", "Fait à Paris"]])
  make(sys.argv[2], [["Contrat de prestation", "Article 1 - Objet", "Le prestataire fournit les services X et Y.", "Prix : 1 200 EUR HT", "Durée : 12 mois"], ["Article 2 - Résiliation", "Préavis de 60 jours.", "Article 3 - Confidentialité", "Fait à Paris"]])
if len(sys.argv) > 3 and sys.argv[1] != "hf":
    c = canvas.Canvas(sys.argv[3], pagesize=A4, encrypt='secret')
    c.drawString(60, 800, "Document confidentiel"); c.showPage(); c.save()
    c = canvas.Canvas(sys.argv[4], pagesize=A4)
    c.drawString(60, 800, "Version 3 avec texte"); c.showPage(); c.rect(50,50,100,100); c.showPage(); c.save()

# En-têtes / pieds de page : hf1.pdf et hf2.pdf (python3 make_fixtures.py hf)
def make_hf(path, header, footer, extra_footer, bodies):
    c = canvas.Canvas(path, pagesize=A4)
    n = len(bodies)
    for i, lines in enumerate(bodies, 1):
        c.setFont("Helvetica", 9)
        c.drawString(60, 810, header)
        c.drawRightString(535, 30, footer.format(i, n))
        if extra_footer:
            c.drawString(60, 30, extra_footer)
        if i == 1:
            c.drawString(60, 60, "1. Note de bas de page unique.")
        c.setFont("Helvetica", 11)
        y = 760
        for l in lines:
            c.drawString(60, y, l); y -= 18
        c.showPage()
    c.save()

if len(sys.argv) > 1 and sys.argv[1] == 'hf':
    body = [["Article 1 - Objet", "Le prestataire fournit le service X."],
            ["Article 2 - Prix", "Prix : 1 000 EUR HT"],
            ["Article 3 - Durée", "Durée : 12 mois"]]
    make_hf("hf1.pdf", "ACME Corp - Contrat confidentiel - 01/12/2026", "Page {} / {}", None, body)
    body2 = [list(b) for b in body]; body2[1][1] = "Prix : 1 200 EUR HT"
    make_hf("hf2.pdf", "ACME Corp - Contrat confidentiel - 07/12/2026", "Page {} sur {}", "Version 2 - brouillon", body2)
