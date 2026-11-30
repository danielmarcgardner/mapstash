# == Schema Information
#
# Table name: places
#
#  id              :bigint           not null, primary key
#  address         :string
#  description     :string
#  image_url       :string
#  lat             :decimal(10, 6)
#  link_url        :string
#  lng             :decimal(10, 6)
#  location_name   :string
#  notes           :text
#  title           :string
#  visited_on      :date
#  created_at      :datetime         not null
#  updated_at      :datetime         not null
#  google_place_id :string
#  user_id         :bigint           not null
#
# Indexes
#
#  index_places_on_google_place_id  (google_place_id)
#  index_places_on_user_id          (user_id)
#
# Foreign Keys
#
#  fk_rails_...  (user_id => users.id)
#
class Place < ApplicationRecord
  belongs_to :user
  has_many :list_places, dependent: :destroy
  # Tags come back in the order they were added to the place (join row id); the first one colors the map pin.
  has_many :place_tags, -> { order(:id) }, dependent: :destroy
  has_many :lists, through: :list_places
  has_many :tags, through: :place_tags

  validates :title, presence: true
  validates :lat, presence: true, numericality: { in: -90..90, allow_nil: true }
  validates :lng, presence: true, numericality: { in: -180..180, allow_nil: true }
  validate :link_url_is_http
  validate :visited_on_is_a_past_date

  def visited?
    visited_on.present?
  end

  private

  def visited_on_is_a_past_date
    # Anything that doesn't cast to a Date (junk string, number, array) would otherwise clear the visit or raise.
    if visited_on_before_type_cast.present? && !visited_on.is_a?(Date)
      errors.add(:visited_on, "is not a valid date")
    # One day of slack: Date.current is UTC, and a user ahead of UTC may already be on tomorrow.
    elsif visited_on&.after?(Date.tomorrow)
      errors.add(:visited_on, "can't be in the future")
    end
  end

  def link_url_is_http
    return if link_url.blank?

    uri = URI.parse(link_url)
    errors.add(:link_url, "must be an http(s) URL") unless uri.is_a?(URI::HTTP) && uri.host.present?
  rescue URI::InvalidURIError
    errors.add(:link_url, "must be an http(s) URL")
  end
end
