# Skill locale, non distribuee

Cette skill appartient a la boutique d'un client (ESTAW Group) : elle nomme des
fournisseurs (Yiwu Renfan, Guangzhou Manjiang), une strategie de marge et des
seuils de prix par marche (FR/DE).

Elle vit donc dans le runtime OpenCode uniquement, pas dans le registre Novahiz,
parce que `package.json > files` publie `skills/` en entier : la mettre au
registre la livrerait a tous les utilisateurs du paquet npm.

Un audit qui la retrouve « au runtime seulement » ne voit pas un oubli mais cette
decision. Pour la redistribuer quand meme, il faut d'abord la deplacer dans un
paquet separe ou retirer ses elements commerciaux.
