#!/usr/bin/env python3
"""Maquettes du bloc de commandes de la page thème (a, b, c).

Lit la build réelle de /themes/sante/ (CSS inliné, vrai balisage, vraies cartes) et remplace seulement le haut
de page, de « Aller à un candidat » jusqu'à la liste des cartes. Aucun script : l'état « avec JavaScript »
est figé (data-js-niveau, data-ordre-js sur <html>, bloc d'ordre non caché).

Usage : python3 generer.py [build-index.html]
"""
import re
import sys
from pathlib import Path

SRC = Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/charte/bloc-avant/themes/sante/index.html')
ICI = Path(__file__).resolve().parent
s = SRC.read_text(encoding='utf-8')

# Morceaux de la page réelle
s = re.sub(r'<script>.*?</script>', '', s, flags=re.S)
s = re.sub(r'<meta http-equiv="content-security-policy"[^>]*>', '', s, flags=re.I)  # la CSP hachée bloquerait la feuille ajoutée
s = s.replace('<html lang="fr">', '<html lang="fr" data-js-niveau data-ordre-js>', 1)
debut = s.index('<details class="acces-candidats">')
prefixe = s[:debut]
acces = s[debut:s.index('</details>', debut) + len('</details>')]
concerne = re.search(r'<section class="concerne-aine".*?</section>', s, re.S).group(0)
couverture = re.search(r'<p class="couverture">.*?</p>', s, re.S).group(0)
cartes = [m.start() for m in re.finditer(r'<li class="cellule"', s)]
trois = s[cartes[0]:cartes[3]]
pied = s[s.index('</main>') + len('</main>'):]

NIVEAUX = [
    ('resume', 'En bref', 'Une phrase par mesure.'),
    ('detaille', 'En détail', 'Le coût annoncé, le calendrier, ce que le texte ne précise pas et la citation du programme.'),
    ('enfant', 'Pour les enfants', 'Des mots simples, avec les mots difficiles expliqués.'),
    ('aine', 'Gros caractères', 'Un texte plus grand et les thèmes qui touchent souvent les retraités en premier.'),
]
AIDE_ORDRE = ('<p class="ordre-aide" id="ordre-aide">Les candidats sont classés par ordre alphabétique du nom, '
              "jamais selon les sondages. L'ordre aléatoire change à chaque chargement de la page.</p>"
              '<p class="ordre-aide ordre-aide-sansjs">L\'ordre aléatoire demande JavaScript.</p>')
ORDRE = ('<div class="ordre" data-ordre-controle><fieldset class="ordre-champ" aria-describedby="ordre-aide">'
         '<legend>Ordre des candidats</legend>'
         '<span class="ordre-option"><input type="radio" name="ordre" id="ordre-alpha" value="alphabetique" checked autocomplete="off"><label for="ordre-alpha">Ordre alphabétique</label></span>'
         '<span class="ordre-option"><input type="radio" name="ordre" id="ordre-alea" value="aleatoire" autocomplete="off"><label for="ordre-alea">Ordre aléatoire</label></span>'
         '<p class="sr-only" role="status" data-ordre-annonce></p></fieldset></div>')


def niveaux(mode):
    """mode : 'simple' (site), 'cartes' (description dans l'étiquette), 'choisie' (description du niveau coché seule)."""
    h = ['<fieldset class="niveaux" id="niveaux" aria-describedby="niveaux-aide"><legend>Niveau de lecture</legend>']
    for cle, nom, desc in NIVEAUX:
        coche = ' checked' if cle == 'resume' else ''
        decrit = f' aria-describedby="niv-{cle}-desc"' if mode == 'choisie' else ''
        etiquette = (f'<span class="niveau-nom">{nom}</span><span class="niveau-desc">{desc}</span>'
                     if mode == 'cartes' else nom)
        h.append(f'<span class="niveau"><input type="radio" name="niveau" id="niv-{cle}" value="{cle}"{coche}{decrit} '
                 f'autocomplete="off"><label for="niv-{cle}">{etiquette}</label></span>')
    if mode == 'choisie':
        h += [f'<p class="niveau-choisi" id="niv-{c}-desc" data-n="{c}">{d}</p>' for c, _, d in NIVEAUX]
    h.append('<p id="niveaux-aide" class="aide">Ce choix s\'applique à toutes les mesures de la page.</p>'
             '<p class="aide aide-sansjs">Sans JavaScript, votre choix n\'est pas mémorisé d\'une page à l\'autre : '
             'il faut le refaire sur chaque page.</p><p class="sr-only" role="status" data-niveau-annonce></p></fieldset>')
    return ''.join(h)


def lecteur(fieldset, contenu):
    return (f'<div class="lecteur" data-contexte="theme" data-nb-mesures="27">{fieldset}'
            f'<div class="lecteur-contenu">{concerne}{contenu}'
            f'<ul class="cellules" data-ordonnable>{trois}</ul></div></div></main>')


# Bouton « Aller à un candidat » (commun) : un contrôle, pas un titre. Rayon de bloc, pas de pastille :
# les pastilles restent réservées aux choix (radios).
CSS_ACCES = """
details.acces-candidats summary{display:inline-flex;align-items:center;gap:.5rem;padding:.5rem 1rem;border:2px solid var(--nuit);border-radius:var(--rayon-bloc);font-size:var(--t-label);list-style:none}
details.acces-candidats summary::after{content:"";width:.5rem;height:.5rem;border:solid;border-width:0 2px 2px 0;rotate:45deg}
[open] summary::after{rotate:-135deg}
details.acces-candidats summary:hover{background:var(--panneau)}
details.acces-candidats summary::-webkit-details-marker{display:none}
details.acces-candidats nav{margin-top:.5rem;padding:.5rem 1rem;border:1px solid var(--bord-carte);border-radius:var(--rayon-bloc);background:var(--carte)}
"""

# Légende dans le cadre (flottante : devient un élément de grille ou de flex comme les pastilles)
CSS_CADRE = """
.lecteur>.niveaux{padding:1rem 0;border-block:1px solid var(--bord-carte);margin-bottom:2rem}
@media (min-width:37.5em){.lecteur>.niveaux{padding:1rem;border:1px solid var(--bord-carte);border-radius:var(--rayon-carte)}}
.lecteur>.niveaux legend{float:left;grid-column:1/-1;flex:1 0 100%;margin:0}
"""

# Choix de l'ordre collé à la liste, légende sur la même ligne que les pastilles (ordinateur)
CSS_ORDRE_LISTE = """
.liste-commandes{margin:0 0 1.5rem}
.liste-commandes .ordre{margin:0 0 .5rem}
.liste-commandes .ordre-aide{margin:0}
@media (min-width:37.5em){.ordre-champ{align-items:center}.ordre-champ legend{float:left;margin:0 .5rem 0 0}}
"""

A_CSS = CSS_ACCES + CSS_CADRE + CSS_ORDRE_LISTE + """
.couverture{margin:0 0 1rem}
@media (min-width:37.5em){.lecteur>.niveaux{inline-size:fit-content;max-inline-size:100%}}
"""

B_CSS = CSS_ACCES + CSS_CADRE + CSS_ORDRE_LISTE + """
.couverture{margin:0 0 1rem}
.lecteur>.niveaux{grid-template-columns:minmax(0,1fr)}
.niveau label{display:grid;grid-template-columns:auto minmax(0,1fr);justify-content:stretch;align-content:start;align-items:start;gap:.25rem .75rem;padding:.75rem 1rem;border-radius:var(--rayon-bloc);text-align:start}
.niveau label::before{margin-top:.3rem}
.niveau-nom{font-weight:700}
.niveau-desc{grid-column:2;font-weight:400;line-height:1.4;hyphens:manual}
.niveau input[id=niv-aine]+label .niveau-nom{font-size:1.25rem;line-height:1.1}
@media (min-width:37.5em){.lecteur>.niveaux{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (min-width:60em){.lecteur>.niveaux{grid-template-columns:repeat(4,minmax(0,1fr))}}
"""

C_CSS = CSS_ACCES.replace("details.acces-candidats summary:hover{background:var(--panneau)}\n", "") + """
.couverture{padding:0;background:0}
.concerne-aine{margin-top:2rem}
[data-contexte=theme]{display:grid;column-gap:2rem;
&>div{display:contents}
&::before{content:"";grid-area:1/1/3/2;border-block:1px solid var(--bord-carte)}
&>.niveaux{grid-area:1/1;align-content:start;margin:0;padding:1rem 0 .75rem}
& legend{float:left;grid-column:1/-1;flex:1 0 100%;margin:0}
& .ordre-bloc{grid-area:2/1;padding-top:.75rem;border-top:1px solid var(--bord-carte)}
&>div>:not(.ordre-bloc){grid-column:1/-1}
}
.niveau-choisi,#niveaux-aide{display:none;flex:1 0 100%;grid-column:1/-1;margin:0}
.niveaux:has(#niv-resume:checked) [data-n=resume],.niveaux:has(#niv-detaille:checked) [data-n=detaille],.niveaux:has(#niv-enfant:checked) [data-n=enfant],.niveaux:has(#niv-aine:checked) [data-n=aine]{display:block}
.ordre-bloc .ordre{margin:0 0 .5rem}
.liste-tete{position:relative;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:1rem;margin:2rem 0}
.liste-tete :is(h2,details){margin:0}
.liste-tete nav{position:absolute;inset-inline:0;top:100%;z-index:2;border:2px solid var(--nuit)}
@media (min-width:64em){[data-contexte=theme]{grid-template-columns:minmax(0,40rem) minmax(0,1fr);
&::before{grid-area:1/1/2/3;border-inline:1px solid var(--bord-carte);border-radius:var(--rayon-carte)}
&>.niveaux{padding-inline-start:1rem}
& .ordre-bloc{grid-area:1/2;margin:1rem 1rem 1rem 0;padding:0 0 0 2rem;border:0 solid var(--bord-carte);border-left-width:1px}
}}
"""


def page(css, corps):
    tete = prefixe.replace('</head>', f'<style>{css}</style></head>', 1)
    return tete + corps + pied


a = (couverture + acces + lecteur(niveaux('simple'),
     '<h2>Les candidats</h2><div class="liste-commandes">' + ORDRE + AIDE_ORDRE + '</div>'))
b = (couverture + acces + lecteur(niveaux('cartes'),
     '<h2>Les candidats</h2><div class="liste-commandes">' + ORDRE + AIDE_ORDRE + '</div>'))
c = (couverture + lecteur(niveaux('choisie'),
     '<div class="ordre-bloc">' + ORDRE + AIDE_ORDRE + '</div>'
     '<div class="liste-tete"><h2>Les candidats</h2>' + acces + '</div>'))

for nom, css, corps in [('a', A_CSS, a), ('b', B_CSS, b), ('c', C_CSS, c)]:
    mini = re.sub(r'\s*\n\s*', '', css)
    (ICI / f'{nom}.html').write_text(page(mini, corps), encoding='utf-8')
    print(nom, 'CSS ajouté', len(mini.encode()), 'octets')
