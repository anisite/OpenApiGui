# POST /shipments

## Colis fragile Montréal → Lyon (markdown)
Un objet à 5 niveaux écrit en markdown : l'expéditeur et le destinataire descendent jusqu'à la position GPS.

```json body
{
  "reference": "EXP-2026-0100",
  "priority": "express",
  "fragile": true,
  "sender": {
    "name": "Atelier Lilas inc.",
    "contact": {
      "email": "expedition@atelier-lilas.example",
      "address": { "street": "1200 rue Saint-Denis", "city": "Montréal", "country": "CA", "geo": { "lat": 45.5155, "lng": -73.5639, "accuracyMeters": 15 } }
    }
  },
  "recipient": {
    "name": "Boutique Part-Dieu",
    "contact": {
      "email": "reception@part-dieu.example",
      "address": { "street": "17 rue Dr Bouchut", "city": "Lyon", "country": "FR", "geo": { "lat": 45.7607, "lng": 4.8575 } }
    }
  },
  "parcels": [
    { "weightKg": 3.5, "dimensions": { "length": 35, "width": 25, "height": 15, "unit": "cm" }, "customs": { "contents": "Verrerie", "declaration": { "hsCode": "7013.49", "value": { "amount": 210, "currency": "CAD" } } } }
  ]
}
```

## Ville du destinataire manquante
Le serveur refuse : l'erreur pointe `recipient.contact.address.city`, quatre niveaux plus bas.

```json body
{
  "reference": "EXP-2026-0101",
  "sender": { "name": "Atelier Lilas inc.", "contact": { "email": "expedition@atelier-lilas.example", "address": { "street": "1200 rue Saint-Denis", "city": "Montréal", "country": "CA" } } },
  "recipient": { "name": "Boutique Part-Dieu", "contact": { "email": "reception@part-dieu.example", "address": { "street": "17 rue Dr Bouchut", "country": "FR" } } },
  "parcels": [{ "weightKg": 1 }]
}
```
