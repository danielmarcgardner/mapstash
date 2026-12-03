# frozen_string_literal: true

module Api
  class PlacesController < ApplicationController
    before_action :authenticate_user!
    before_action :set_place, only: %i[show update destroy]

    def index
      @places = current_user.places.includes(:tags, :list_places).order(created_at: :desc)
      # Subqueries, not joins: a join on tags would trim the preloaded tags and duplicate places.
      # Within tag_ids, and within list_id (one id or list_id[]), a place matches any of them; the groups combine.
      if params[:tag_ids].present?
        tags = current_user.tags.where(id: Array(params[:tag_ids]))
        @places = @places.where(id: PlaceTag.where(tag: tags).select(:place_id))
      end
      if params[:list_id].present?
        lists = current_user.lists.where(id: Array(params[:list_id]))
        @places = @places.where(id: ListPlace.where(list: lists).select(:place_id))
      end
      @places = @places.where.not(visited_on: nil) if params[:visited] == "true"
      @places = @places.where(visited_on: nil) if params[:visited] == "false"
      render json: @places, status: :ok
    end

    def show
      render json: @place, status: :ok
    end

    def create
      @place = current_user.places.new
      save_place(:created)
    end

    def update
      save_place(:ok)
    end

    def destroy
      @place.destroy!
      head :no_content
    end

    private

    def set_place
      @place = current_user.places.find(params[:id])
    end

    # Ownership is checked before anything is written. Join rows on a saved place are written on assignment,
    # so assignment and save! share one transaction; RecordInvalid rolls it back and ApplicationController renders the 422.
    def save_place(status)
      attrs = place_params
      tags = owned!(current_user.tags, attrs.delete(:tag_ids), :tag_ids) if attrs.key?(:tag_ids)
      lists = owned!(current_user.lists, attrs.delete(:list_ids), :list_ids) if attrs.key?(:list_ids)

      Place.transaction do
        @place.assign_attributes(attrs)
        @place.tags = tags if tags
        @place.lists = lists if lists
        @place.save!
      end
      render json: @place, status: status
    end

    # Records for ids the current user owns, in the order the ids were sent; any unknown or foreign id is a 422.
    def owned!(scope, ids, attribute)
      ids = ids.compact_blank.map(&:to_s).uniq
      records = scope.where(id: ids).to_a
      # Sorted, not looked up by id: an id the database reads as a number ("01") still matches its record.
      return records.sort_by { |record| ids.index(record.id.to_s) || ids.size } if records.size == ids.size

      @place.errors.add(attribute, "must all belong to you")
      raise ActiveRecord::RecordInvalid, @place
    end

    def place_params
      params.require(:place).permit(:title, :address, :lat, :lng, :description, :link_url, :image_url, :location_name, :notes,
                                    :google_place_id, tag_ids: [], list_ids: [])
    end
  end
end
