---
layout: page
title: "News"
---

{% for item in site.data.news.news %}
<div class="row g-5 mb-5">
  <div class="col-md-12">
    {% if item.category %}<span class="badge news-category news-category-{{ item.category | downcase }}">{{ item.category }}</span>{% endif %}
    <span class="news-date">[{{ item.date }}]</span>
    {% if item.content %}
      {{ item.content | markdownify | remove: '<p>' | remove: '</p>' }}
    {% elsif item.link contains '://' %}
      <a href="{{ item.link }}">{{ item.title }}</a>
    {% else %}
      <a href="{{ site.github.url }}{{ item.link }}">{{ item.title }}</a>
    {% endif %}
  </div>
</div>
{% endfor %}
