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
make(sys.argv[1], [["Contrat de prestation", "Article 1 - Objet", "Le prestataire fournit le service X.", "Prix : 1 000 EUR HT", "Durée : 12 mois"], ["Article 2 - Résiliation", "Préavis de 30 jours.", "Fait à Paris"]])
make(sys.argv[2], [["Contrat de prestation", "Article 1 - Objet", "Le prestataire fournit les services X et Y.", "Prix : 1 200 EUR HT", "Durée : 12 mois"], ["Article 2 - Résiliation", "Préavis de 60 jours.", "Article 3 - Confidentialité", "Fait à Paris"]])
if len(sys.argv) > 3:
    c = canvas.Canvas(sys.argv[3], pagesize=A4, encrypt='secret')
    c.drawString(60, 800, "Document confidentiel"); c.showPage(); c.save()
    c = canvas.Canvas(sys.argv[4], pagesize=A4)
    c.drawString(60, 800, "Version 3 avec texte"); c.showPage(); c.rect(50,50,100,100); c.showPage(); c.save()
